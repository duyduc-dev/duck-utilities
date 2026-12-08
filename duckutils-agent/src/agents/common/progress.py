"""Step events, kept deliberately small:

    step_started   {step_id, label}
    step_progress  {step_id, progress: {total, completed, failed, pending}}   (only steps that work through items)
    step_completed {step_id, outcome: completed | needs_review | failed | skipped, message?}
    step_failed    {step_id, error}

`step_id` is always an `id` from the step tree sent in `run_started`.
"""

import functools
from contextlib import asynccontextmanager
from typing import Callable

from langchain_core.runnables import RunnableConfig

from src.agents.common.steps import Step
from src.core.events import EventType
from src.core.logging import log_context
from src.models import JobStatus


def get_emit(config: RunnableConfig) -> Callable[..., None]:
    emit = (config.get("configurable") or {}).get("emit")

    # without the service (tests, scripts) events go nowhere
    return emit or (lambda type_, **fields: None)


def tracked_node(step: Step):
    """Wrap a node: automatically emit step_started/step_completed/step_failed and record the step in state.

    The inner node returns its state update as usual. It may also return `step_outcome`
    ("completed" | "needs_review" | "failed" | "skipped", default "completed"); that key is consumed here
    and never reaches the state.
    """

    def decorator(fn):
        @functools.wraps(fn)
        async def wrapper(state, config: RunnableConfig):
            with log_context(step_id=step.id):
                return await execute(state, config)

        async def execute(state, config: RunnableConfig):
            emit = get_emit(config)
            recorder = None if step.children else (config.get("configurable") or {}).get("recorder")
            emit(EventType.STEP_STARTED, step_id=step.id, label=step.label)
            if recorder:
                await recorder.step_started(step.id)
            try:
                out = await fn(state, config)
            except Exception as exc:
                if recorder:
                    await recorder.step_finished(step.id, JobStatus.FAILED, str(exc))
                # An error may carry a list of problems (exc.issues): let the UI show them all.
                extra = {"issues": exc.to_dict()} if getattr(exc, "issues", None) else {}
                emit(
                    EventType.STEP_FAILED,
                    step_id=step.id,
                    error=str(exc),
                    **extra,
                )
                raise
            out = dict(out or {})
            outcome = out.pop("step_outcome", "completed")
            steps = dict(out.get("steps") or {})
            steps[step.id] = "completed"
            out["steps"] = steps
            if recorder:
                await recorder.step_finished(step.id, JobStatus.COMPLETED)
            emit(EventType.STEP_COMPLETED, step_id=step.id, outcome=outcome)
            return out

        return wrapper

    return decorator


class ItemProgress:
    """Counts for a step that works through N items. `pending = total - completed - failed`.

    Every event carries the full picture (never a delta), so a client that reconnects is
    correct after the next event. `finalize()` guarantees nothing is left pending.
    """

    def __init__(self, config: RunnableConfig, step: Step, total: int) -> None:
        self._config = config
        self._step = step
        self._total = total
        self._done: dict[str, bool] = {}  # item id -> succeeded

    @property
    def failed(self) -> int:
        return sum(1 for ok in self._done.values() if not ok)

    @property
    def all_failed(self) -> bool:
        return self._total > 0 and self.failed == self._total

    def snapshot(self) -> dict:
        completed = sum(1 for ok in self._done.values() if ok)
        failed = len(self._done) - completed
        return {
            "total": self._total,
            "completed": completed,
            "failed": failed,
            "pending": self._total - completed - failed,
        }

    def set_total(self, total: int) -> None:
        if isinstance(total, bool) or not isinstance(total, int) or total < len(self._done):
            raise ValueError("Progress total must cover all finished items")
        self._total = total
        self.emit()

    def done(self, item_id: str, ok: bool = True, *, emit: bool = True) -> None:
        if item_id in self._done:
            return
        self._done[item_id] = ok
        if emit:
            self.emit()

    def emit(self) -> None:
        get_emit(self._config)(
            EventType.STEP_PROGRESS, step_id=self._step.id, progress=self.snapshot()
        )

    def finalize(self) -> None:
        """Whatever never finished is a failure: a finished step has no pending items."""
        missing = self._total - len(self._done)
        if missing <= 0:
            return
        for index in range(missing):
            self._done[f"__unfinished_{index}"] = False
        self.emit()


class StepHandle:
    """Lets the body of `step_scope` state how the step ended and exposes its item progress."""

    def __init__(self, progress: ItemProgress | None) -> None:
        self.outcome = "completed"
        self.message: str | None = None
        self.progress = progress


@asynccontextmanager
async def step_scope(config: RunnableConfig, step: Step, total: int | None = None):
    """Emit started/completed/failed for a sub step.

    Pass `total` for a step that works through items: it then sends step_progress (starting at
    0/total) and `handle.progress.done(item_id, ok)` moves the counts.
    """
    with log_context(step_id=step.id):
        emit = get_emit(config)
        emit(EventType.STEP_STARTED, step_id=step.id, label=step.label)

        handle = StepHandle(ItemProgress(config, step, total) if total is not None else None)
        if handle.progress:
            handle.progress.emit()

        try:
            yield handle
        except Exception as exc:
            if handle.progress:
                handle.progress.finalize()
            emit(EventType.STEP_FAILED, step_id=step.id, error=str(exc))
            raise

        if handle.progress:
            handle.progress.finalize()
            # Some failed items still leave a completed step; only when nothing at all succeeded
            # did the step fail to do its job.
            if handle.progress.all_failed:
                handle.outcome = "failed"
            if handle.progress.failed and not handle.message:
                handle.message = f"{handle.progress.failed} of {handle.progress.snapshot()['total']} items failed"

        extra = {"message": handle.message} if handle.message else {}
        emit(
            EventType.STEP_COMPLETED,
            step_id=step.id,
            outcome=handle.outcome,
            **extra,
        )
