"""Chat service for managing agent runs."""
import asyncio
import uuid
from typing import Any
from dataclasses import dataclass, field
from datetime import datetime, timezone

from langgraph.checkpoint.memory import MemorySaver

from src.orchestrator.graph import build_orchestrator
from src.orchestrator.registry import get_execution
from src.core.config import get_settings
from src.core.logging import get_logger
from src.models import JobStatus
from src.services.job_recorder import JobRecorder

logger = get_logger(__name__)


@dataclass
class RunContext:
    """Context for a running agent workflow."""
    thread_id: str
    run_id: str
    workflow: str
    user_id: str | None
    state: dict
    position: int | None = None
    task: asyncio.Task | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


class ChatService:
    """Manages chat runs and SSE streaming."""

    def __init__(self, graph, settings):
        self.graph = graph
        self.settings = settings
        self._runs: dict[str, RunContext] = {}  # thread_id -> RunContext
        self._queue: list[str] = []  # thread_ids in queue order
        self._tasks: set[asyncio.Task] = set()  # keeps a run alive while it records how it ended

    async def start(self, user_id: str, req) -> RunContext:
        """Start a new run."""
        thread_id = req.thread_id or str(uuid.uuid4())[:8]
        run_id = str(uuid.uuid4())

        # Validate workflow
        workflow_name = req.workflow or "pdf_translation"
        try:
            spec = get_execution(workflow_name)
        except Exception:
            raise ValueError(f"Unknown workflow: {workflow_name}")

        # Validate payload
        payload = spec.validate_payload(req.payload)

        # Build initial state
        state = {
            "message": req.message,
            "user_id": user_id,
            "run_id": run_id,
            "payload": payload,
            "workflow": workflow_name,
            "results": {},
            "steps": {},
        }

        # Check if there's a run in progress
        if thread_id in self._runs:
            existing = self._runs[thread_id]
            if existing.position is not None:
                # Run is queued, update position
                position = self._queue.index(thread_id) + 1
                existing.position = position
                return existing
            else:
                raise ValueError("Run in progress")

        # Add to queue
        position = len(self._queue) + 1
        self._queue.append(thread_id)

        ctx = RunContext(
            thread_id=thread_id,
            run_id=run_id,
            workflow=workflow_name,
            user_id=user_id,
            state=state,
            position=position,
        )
        self._runs[thread_id] = ctx

        return ctx

    async def sse(self, ctx: RunContext):
        """Stream events as SSE."""
        import json

        # If queued, send queue events
        if ctx.position and ctx.position > 1:
            yield f"event: run_queued\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id, 'workflow': ctx.workflow, 'position': ctx.position})}\n\n"

        # Execute the graph
        task: asyncio.Task | None = None
        try:
            # Remove from queue when starting
            if ctx.thread_id in self._queue:
                self._queue.remove(ctx.thread_id)
            ctx.position = None

            # Send run_started event
            spec = get_execution(ctx.workflow)
            yield f"event: run_started\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id, 'workflow': ctx.workflow, 'steps': [s.to_dict() for s in spec.steps]})}\n\n"

            # Run the graph in a task and stream what its steps emit, as they emit it
            events: asyncio.Queue = asyncio.Queue()

            def emit(type_: str, **fields) -> None:
                if type_ != "token":  # one per piece of the answer, and it is the user's text
                    logger.info(str(type_), thread_id=ctx.thread_id, run_id=ctx.run_id, **fields)
                events.put_nowait((str(type_), fields))

            config = {"configurable": {"thread_id": ctx.thread_id, "emit": emit,
                                       "tool_timeout": self.settings.tool_timeout_seconds}}

            async def run_graph() -> dict:
                try:
                    recorder = await JobRecorder.start(
                        uuid.UUID(ctx.run_id), ctx.workflow, ctx.thread_id, ctx.user_id, ctx.state["payload"]
                    )
                    config["configurable"]["recorder"] = recorder
                    try:
                        await self.graph.ainvoke(ctx.state, config=config)
                        results = (await self.graph.aget_state(config)).values.get("results", {})
                        if spec.public_results:
                            results = spec.public_results(results)
                    except asyncio.CancelledError:
                        await recorder.finish(JobStatus.CANCELLED)
                        raise
                    except Exception as exc:
                        await recorder.finish(JobStatus.FAILED, error=str(exc))
                        raise
                    await recorder.finish(JobStatus.COMPLETED, result=results)
                    return results
                finally:
                    events.put_nowait(None)

            logger.info("run_started", thread_id=ctx.thread_id, run_id=ctx.run_id, workflow=ctx.workflow)
            task = ctx.task = asyncio.create_task(run_graph())
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)
            while True:
                try:
                    item = await asyncio.wait_for(events.get(), timeout=15)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if item is None:
                    break
                yield f"event: {item[0]}\ndata: {json.dumps(item[1])}\n\n"

            await asyncio.wait([task])
            if task.cancelled():
                logger.warning("run_cancelled", thread_id=ctx.thread_id, run_id=ctx.run_id)
                yield f"event: run_cancelled\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id})}\n\n"
                return
            public_results = task.result()  # re-raises a failure from the graph

            # Send run_completed
            logger.info("run_completed", thread_id=ctx.thread_id, run_id=ctx.run_id)
            yield f"event: run_completed\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id, 'workflow': ctx.workflow, 'outcome': 'completed', 'results': public_results})}\n\n"

        except Exception as e:
            logger.exception("run_failed", thread_id=ctx.thread_id, run_id=ctx.run_id)
            yield f"event: run_failed\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id, 'workflow': ctx.workflow, 'error': str(e), 'error_type': type(e).__name__})}\n\n"
        finally:
            # The client went away: stop the work too
            if task and not task.done():
                task.cancel()
                logger.warning("run_cancelled", thread_id=ctx.thread_id, run_id=ctx.run_id)
            # Clean up
            if ctx.thread_id in self._runs:
                del self._runs[ctx.thread_id]

    async def get_run(self, user_id: str, thread_id: str) -> dict | None:
        """Get run record by thread ID."""
        ctx = self._runs.get(thread_id)
        if not ctx:
            return None
        return {
            "thread_id": ctx.thread_id,
            "run_id": ctx.run_id,
            "status": "queued" if ctx.position else "running",
            "result": None,
            "error": None,
            "created_at": ctx.created_at.timestamp(),
            "updated_at": datetime.now(timezone.utc).timestamp(),
        }

    def cancel(self, user_id: str, thread_id: str) -> bool:
        """Cancel a run."""
        ctx = self._runs.get(thread_id)
        if not ctx:
            return False
        if ctx.task:
            ctx.task.cancel()  # the stream removes the run once it has stopped
        else:
            if thread_id in self._queue:
                self._queue.remove(thread_id)
            del self._runs[thread_id]
        return True

    async def shutdown(self):
        """Shutdown the service."""
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._runs.clear()
        self._queue.clear()