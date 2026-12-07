"""Chat service for managing agent runs."""
import uuid
from typing import Any
from dataclasses import dataclass, field
from datetime import datetime, timezone

from langgraph.checkpoint.memory import MemorySaver

from src.orchestrator.graph import build_orchestrator
from src.orchestrator.registry import get_execution
from src.core.config import get_settings


@dataclass
class RunContext:
    """Context for a running agent workflow."""
    thread_id: str
    run_id: str
    workflow: str
    user_id: str
    state: dict
    position: int | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


class ChatService:
    """Manages chat runs and SSE streaming."""

    def __init__(self, graph, settings):
        self.graph = graph
        self.settings = settings
        self._runs: dict[str, RunContext] = {}  # thread_id -> RunContext
        self._queue: list[str] = []  # thread_ids in queue order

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
        try:
            # Remove from queue when starting
            if ctx.thread_id in self._queue:
                self._queue.remove(ctx.thread_id)
            ctx.position = None

            # Send run_started event
            spec = get_execution(ctx.workflow)
            yield f"event: run_started\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id, 'workflow': ctx.workflow, 'steps': [s.to_dict() for s in spec.steps]})}\n\n"

            # Run the graph
            config = {"configurable": {"thread_id": ctx.thread_id}}
            async for event in self.graph.astream(ctx.state, config=config):
                # Convert LangGraph events to SSE
                for key, value in event.items():
                    if key == "__interrupt__":
                        continue
                    # Emit step events
                    if isinstance(value, dict) and "steps" in value:
                        for step_id, status in value["steps"].items():
                            if status == "completed":
                                yield f"event: step_completed\ndata: {json.dumps({'step_id': step_id, 'outcome': 'completed'})}\n\n"

            # Get final state
            final_state = await self.graph.aget_state(config)
            results = final_state.values.get("results", {})

            # Send run_completed
            spec = get_execution(ctx.workflow)
            public_results = spec.public_results(results) if spec.public_results else results
            yield f"event: run_completed\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id, 'workflow': ctx.workflow, 'outcome': 'completed', 'results': public_results})}\n\n"

        except Exception as e:
            yield f"event: run_failed\ndata: {json.dumps({'thread_id': ctx.thread_id, 'run_id': ctx.run_id, 'workflow': ctx.workflow, 'error': str(e), 'error_type': type(e).__name__})}\n\n"
        finally:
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
        if thread_id in self._runs:
            if thread_id in self._queue:
                self._queue.remove(thread_id)
            del self._runs[thread_id]
            return True
        return False

    async def shutdown(self):
        """Shutdown the service."""
        self._runs.clear()
        self._queue.clear()