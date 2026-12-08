"""Chat service for managing agent runs.

A run is a background task of this process. The event stream only watches it: closing the
stream does not stop the run, `cancel` does.
"""

import asyncio
import json
import uuid
from dataclasses import dataclass, field

from src.core.logging import get_logger
from src.models import JobStatus
from src.orchestrator.registry import get_execution
from src.services.job_recorder import JobRecorder
from src.services.run_record_service import RunRecordService

logger = get_logger(__name__)
_CANCEL_WAIT_SECONDS = 10


@dataclass
class RunContext:
    """Context for a running agent workflow."""

    thread_id: str
    run_id: str
    workflow: str
    user_id: str | None
    state: dict
    events: asyncio.Queue = field(default_factory=asyncio.Queue)  # (name, data), then None
    task: asyncio.Task | None = None


class ChatService:
    """Manages chat runs and SSE streaming."""

    def __init__(self, graph, settings, records: RunRecordService | None = None):
        self.graph = graph
        self.settings = settings
        self.records = records or RunRecordService()
        self._runs: dict[str, RunContext] = {}  # thread_id -> run in progress

    async def start(self, user_id: str | None, req) -> RunContext:
        """Record a new run and set it going."""
        thread_id = req.thread_id or str(uuid.uuid4())[:8]
        workflow_name = req.workflow or "pdf_translation"
        try:
            spec = get_execution(workflow_name)
        except Exception:
            raise ValueError(f"Unknown workflow: {workflow_name}")
        payload = spec.validate_payload(req.payload)
        if thread_id in self._runs:
            raise ValueError("Run in progress")

        run_id = str(uuid.uuid4())
        state = {
            "message": req.message,
            "user_id": user_id,
            "run_id": run_id,
            "payload": payload,
            "workflow": workflow_name,
            "results": {},
            "steps": {},
        }
        ctx = RunContext(thread_id, run_id, workflow_name, user_id, state)
        self._runs[thread_id] = ctx  # before awaiting, so the thread cannot be started twice
        try:
            recorder = await JobRecorder.start(
                uuid.UUID(run_id),
                workflow_name,
                thread_id,
                user_id,
                payload,
            )
        except BaseException:
            del self._runs[thread_id]
            raise
        ctx.events.put_nowait(
            (
                "run_started",
                {
                    "thread_id": thread_id,
                    "run_id": run_id,
                    "workflow": workflow_name,
                    "steps": [s.to_dict() for s in spec.steps],
                },
            )
        )
        logger.info(
            "run_started",
            thread_id=thread_id,
            run_id=run_id,
            workflow=workflow_name,
        )
        ctx.task = asyncio.create_task(self._execute(ctx, spec, recorder))
        return ctx

    async def sse(self, ctx: RunContext):
        """Stream the events of a run as SSE."""
        while True:
            try:
                item = await asyncio.wait_for(ctx.events.get(), timeout=15)
            except TimeoutError:
                yield ": keepalive\n\n"
                continue
            if item is None:
                return
            yield f"event: {item[0]}\ndata: {json.dumps(item[1])}\n\n"

    async def get_run(self, user_id: str | None, thread_id: str) -> dict | None:
        """The newest run of the thread, while it runs and after it ended."""

        def active_run_id() -> str | None:
            ctx = self._runs.get(thread_id)
            return ctx.run_id if ctx else None

        return await self.records.get(user_id, thread_id, active_run_id)

    async def cancel(self, user_id: str | None, thread_id: str) -> bool:
        """Stop the run in progress, and return once that is recorded."""
        ctx = self._runs.get(thread_id)
        if not ctx or not ctx.task or (user_id and ctx.user_id != user_id):
            return False
        ctx.task.cancel()
        await asyncio.wait([ctx.task], timeout=_CANCEL_WAIT_SECONDS)
        return True

    async def shutdown(self):
        """Shutdown the service."""
        tasks = [ctx.task for ctx in self._runs.values() if ctx.task]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._runs.clear()

    async def _execute(self, ctx: RunContext, spec, recorder: JobRecorder) -> None:
        ids = {
            "thread_id": ctx.thread_id,
            "run_id": ctx.run_id,
        }

        def emit(type_: str, **fields) -> None:
            if type_ != "token":  # one per piece of the answer, and it is the user's text
                logger.info(str(type_), **ids, **fields)
            ctx.events.put_nowait((str(type_), fields))

        config = {
            "configurable": {
                "thread_id": ctx.thread_id,
                "emit": emit,
                "recorder": recorder,
                "tool_timeout": self.settings.tool_timeout_seconds,
            }
        }
        try:
            await self.graph.ainvoke(ctx.state, config=config)
            results = (await self.graph.aget_state(config)).values.get("results", {})
            if spec.public_results:
                results = spec.public_results(results)
            await recorder.finish(JobStatus.COMPLETED, result=results)
            logger.info("run_completed", **ids)
            ctx.events.put_nowait(
                (
                    "run_completed",
                    {
                        **ids,
                        "workflow": ctx.workflow,
                        "outcome": "completed",
                        "results": results,
                    },
                )
            )
        except asyncio.CancelledError:
            logger.warning("run_cancelled", **ids)
            await recorder.finish(JobStatus.CANCELLED)
            ctx.events.put_nowait(("run_cancelled", ids))
            raise
        except Exception as exc:
            logger.exception("run_failed", **ids)
            error = str(exc) or type(exc).__name__
            await recorder.finish(JobStatus.FAILED, error=error)
            ctx.events.put_nowait(
                (
                    "run_failed",
                    {
                        **ids,
                        "workflow": ctx.workflow,
                        "error": error,
                        "error_type": type(exc).__name__,
                    },
                )
            )
        finally:
            self._runs.pop(ctx.thread_id, None)
            ctx.events.put_nowait(None)
