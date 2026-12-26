"""Runs the chat workflow for one message and gives its events as SSE.

The record of the run (`jobs`) holds only the model id and counts, never message text.
The graph has no checkpointer, so the history lives in memory for the length of the run.
Closing the stream stops the run: the reply is only useful to the caller that reads it.
"""

import asyncio
import json
import uuid
from datetime import datetime, timezone

from src.agents.common.deps import AppDeps
from src.core.config import Settings
from src.core.events import EventType
from src.core.execution import ExecutionName
from src.core.logging import get_logger
from src.llm.usage import metered
from src.models import JobStatus
from src.services.job_recorder import JobRecorder
from src.services.chat.browser_requests import BrowserRequests
from src.tools.client.broker import ClientToolBroker
from src.workflows.chat.graph import CHAT_WORKFLOW

logger = get_logger(__name__)
_KEEPALIVE_SECONDS = 15
_STOP_WAIT_SECONDS = 10


class ChatRunService:
    """Call from outside: start, sse, cancel, submit_tool_result."""

    def __init__(self, deps: AppDeps, settings: Settings):
        self.graph = CHAT_WORKFLOW.build_graph(deps)
        self.llm = deps.llm
        self.settings = settings
        self._runs: dict[str, tuple[str | None, asyncio.Task | None, dict]] = {}  # run_id -> user, task, payload
        self._brokers: dict[str, ClientToolBroker] = {}  # run_id -> its calls, coding mode only
        self.browser = BrowserRequests()  # the requests to the user's own browser

    async def start(self, user_id: str | None, run_id: uuid.UUID, payload: dict) -> asyncio.Queue:
        """Record the run and set it going. Gives the queue its events arrive in.

        Raises ValueError("Run in progress") if the run id is already running, ValueError
        about the model if it is not in the catalog, and ValueError if `client_tools` are asked
        for without a user or with a model that cannot call tools.
        """
        info = await self.llm.catalog.resolve(payload.get("model_id"))  # before anything is recorded
        client_tools = list(dict.fromkeys(payload.get("client_tools") or []))
        if client_tools:
            if not user_id:
                raise ValueError("client_tools needs the X-User-Id header")
            if not (info.provider == "free_claude_code" and info.supports_tools):
                raise ValueError("This model cannot call tools")
        run_key = str(run_id)
        if run_key in self._runs:
            raise ValueError("Run in progress")

        # one dummy entry first, so the same run cannot be started twice while awaiting
        events: asyncio.Queue = asyncio.Queue()
        self._runs[run_key] = (user_id, None, payload)
        try:
            recorder = await JobRecorder.start(
                run_id,
                ExecutionName.CHAT,
                run_key,
                user_id,
                {
                    "model_id": payload.get("model_id"),
                    "message_count": len(payload["messages"]),
                },
            )
        except BaseException:
            del self._runs[run_key]
            raise
        if client_tools:
            self._brokers[run_key] = ClientToolBroker(
                user_id, client_tools, self.settings.client_tool_timeout_seconds
            )

        task = asyncio.create_task(self._execute(run_key, user_id, payload, recorder, events))
        self._runs[run_key] = (user_id, task, payload)
        return events

    async def sse(self, events: asyncio.Queue, run_id: uuid.UUID, payload: dict):
        """Give the events of a run as SSE. Closing this generator stops the run."""
        run_key = str(run_id)
        # Generate assistant message ID for the reply
        assistant_message_id = str(uuid.uuid4())
        # The user's last message is the one being answered
        user_message = payload["messages"][-1]
        # Send message_started event with user message and assistant message ID
        now = datetime.now(timezone.utc).isoformat()
        yield _line(
            "message_started",
            {
                "userMessage": {
                    "id": str(uuid.uuid4()),
                    "role": user_message["role"],
                    "content": user_message["content"],
                    "attachment": None,
                    "status": "completed",
                    "createdAt": now,
                },
                "assistantMessageId": assistant_message_id,
            },
        )
        try:
            while True:
                try:
                    item = await asyncio.wait_for(events.get(), timeout=_KEEPALIVE_SECONDS)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if item is None:
                    return
                yield _line(*item)
        finally:
            await self.cancel(None, run_key)

    async def cancel(self, user_id: str | None, run_id: str) -> bool:
        """Stop the run if it is still going, and return once that is recorded."""
        entry = self._runs.get(run_id)
        if not entry or entry[1] is None or (user_id and entry[0] != user_id):
            return False
        entry[1].cancel()
        await asyncio.wait([entry[1]], timeout=_STOP_WAIT_SECONDS)
        return True

    def submit_tool_result(
        self,
        user_id: str,
        run_id: str,
        call_id: str,
        status: str,
        content: str,
    ) -> str:
        """The CLI's result of a call: "accepted", "answered" or "unknown".

        Only the user of the run may answer; anyone else is told the call is unknown.
        """
        broker = self._brokers.get(run_id)
        if broker is None or broker.user_id != user_id:
            return "unknown"
        return broker.resolve(call_id, status, content)

    def submit_browser_result(self, user_id: str, run_id: str, request_id: str, result: dict) -> bool:
        """The frontend's result of a `browser_request`. False when no such request of this user waits."""
        return self.browser.resolve(run_id, user_id, request_id, result)

    async def shutdown(self) -> None:
        tasks = [task for _, task, _ in self._runs.values() if task]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._runs.clear()

    async def _execute(
        self,
        run_key: str,
        user_id: str | None,
        payload: dict,
        recorder: JobRecorder,
        events: asyncio.Queue,
    ) -> None:
        def emit(type_: str, **fields) -> None:
            # the pieces of the reply are the user's text: they are sent, never logged
            if type_ == EventType.TOKEN:
                events.put_nowait(("delta", {"text": fields["text"]}))
            elif type_ == EventType.REVISED:
                events.put_nowait(("revised", {"text": fields["text"]}))
            elif type_ == EventType.USAGE:
                events.put_nowait(("usage", fields))
            elif type_ == EventType.THINKING:
                events.put_nowait(("thinking", {"text": fields["text"]}))
            elif type_ == EventType.TITLE:
                events.put_nowait(("title", {"title": fields["title"]}))
            elif type_ == EventType.TITLE:
                events.put_nowait(("title", {"title": fields["title"]}))
            elif type_ == EventType.TOOL_CALL:
                events.put_nowait(
                    (
                        "tool_call",
                        {
                            "tool": fields["tool"],
                            "args": fields["args"],
                        },
                    )
                )
            elif type_ == EventType.CLIENT_TOOL_CALL:
                events.put_nowait(
                    (
                        "client_tool_call",
                        {
                            "callId": fields["call_id"],
                            "tool": fields["tool"],
                            "args": fields["args"],
                            "timeoutSeconds": fields["timeout_seconds"],
                        },
                    )
                )
            elif type_ == EventType.BROWSER_REQUEST:
                events.put_nowait(
                    (
                        "browser_request",
                        {
                            "id": fields["id"],
                            "action": fields["action"],
                            **{
                                key: fields[name]
                                for name, key in (
                                    ("run_id", "runId"),
                                    ("tab_id", "tabId"),
                                    ("tab_ids", "tabIds"),
                                    ("reuse_key", "reuseKey"),
                                    ("front", "front"),
                                    ("seconds", "seconds"),
                                    ("title", "title"),
                                    ("index", "index"),
                                    ("text", "text"),
                                    ("url", "url"),
                                    ("why", "why"),
                                )
                                if name in fields
                            },
                        },
                    )
                )
            elif type_ == EventType.ARTIFACT:
                events.put_nowait(
                    (
                        "artifact",
                        # nested: the client reads events as {type: name, ...data}, and "type" is taken
                        {
                            "artifact": {
                                "id": fields["id"],
                                "type": fields["type"],
                                "title": fields["title"],
                                "version": fields["version"],
                                "versionBefore": fields.get("version_before"),
                                "action": fields["action"],
                            },
                        },
                    )
                )
            elif type_ == EventType.MEMORY:
                events.put_nowait(("memory", fields))
            elif type_ == EventType.QUESTION:
                events.put_nowait(
                    (
                        "question",
                        {
                            "question": fields["question"],
                            "options": fields["options"],
                        },
                    )
                )
            elif type_ == EventType.TOOL_STEP:
                events.put_nowait(
                    (
                        "tool_step",
                        {
                            "tool": fields["tool"],
                            "kind": fields["kind"],
                            "steps": fields.get("steps"),
                            "step_id": fields.get("step_id"),
                            "label": fields.get("label"),
                            "progress": fields.get("progress"),
                            "outcome": fields.get("outcome"),
                            "error": fields.get("error"),
                        },
                    )
                )
            elif type_ == EventType.FILE_READY:
                events.put_nowait(
                    (
                        "file",
                        {
                            "file_name": fields["file_name"],
                            "path": fields["path"],
                            "content_type": fields["content_type"],
                        },
                    )
                )
            elif type_ == EventType.TOOL_RESULT:
                events.put_nowait(
                    (
                        "tool_result",
                        {
                            "tool": fields["tool"],
                            "ok": fields["ok"],
                            "result": fields["result"],
                        },
                    )
                )

        config = {
            "configurable": {
                "emit": emit,
                "recorder": recorder,
                "tool_timeout": self.settings.tool_timeout_seconds,
                "client_tools": self._brokers.get(run_key),
                "browser": self.browser,
            }
        }
        state = {
            "message": "",  # the history is in the payload; nothing is repeated
            "user_id": user_id,
            "run_id": run_key,
            "payload": payload,
            "workflow": ExecutionName.CHAT,
            "results": {},
            "steps": {},
        }
        try:
            with metered(lambda usage: emit(EventType.USAGE, **usage)):
                result = await self.graph.ainvoke(state, config=config)
            results = CHAT_WORKFLOW.public_results(result.get("results", {}))
            await recorder.finish(JobStatus.COMPLETED, result=results)
            logger.info("chat_run_completed", run_id=run_key)
            events.put_nowait(
                (
                    "completed",
                    {
                        "run_id": run_key,
                        "finish_reason": results.get("finish_reason"),
                    },
                )
            )
        except asyncio.CancelledError:
            logger.warning("chat_run_cancelled", run_id=run_key)
            await recorder.finish(JobStatus.CANCELLED)
            raise
        except Exception as exc:
            logger.exception("chat_run_failed", run_id=run_key)
            error = str(exc) or type(exc).__name__
            await recorder.finish(JobStatus.FAILED, error=error)
            events.put_nowait(("error", {"message": error}))
        finally:
            self._runs.pop(run_key, None)
            self._brokers.pop(run_key, None)  # later results are unknown
            self.browser.clear_run(run_key)
            events.put_nowait(None)


def _line(name: str, data: dict) -> str:
    return f"event: {name}\ndata: {json.dumps(data)}\n\n"
