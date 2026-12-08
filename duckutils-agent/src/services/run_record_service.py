"""What a client polling a run is told: status, steps and pages."""

from typing import Callable

from src.agents.common.steps import Step
from src.agents.pdf_translation.steps import Node
from src.models import JobStatus
from src.orchestrator.registry import get_execution
from src.repositories.run_repository import RunRepository, StoredRun

_INTERRUPTED = "The agent stopped while this run was in progress"
_RUN_STATUS = {JobStatus.PENDING: "queued"}
# a cancelled step did not fail: it is simply not done
_STEP_STATUS = {
    JobStatus.RUNNING: "running",
    JobStatus.COMPLETED: "completed",
    JobStatus.FAILED: "failed",
}


class RunRecordService:
    """Call from outside: get."""

    def __init__(self, repository: RunRepository | None = None):
        self.repository = repository or RunRepository()

    async def get(
        self, user_id: str | None, thread_id: str, active_run_id: Callable[[], str | None]
    ) -> dict | None:
        """`active_run_id` says which run this process is working on for the thread right now.

        It is asked after each read: a run is registered before its row is written and removed
        after its last status is written, so a row read as running with no worker has either
        just ended (reading again shows how) or was left behind by a dead process.
        """
        suspect = None
        while True:
            run = await self.repository.latest(thread_id, user_id)
            if run is None:
                return None
            run_id = str(run.job.id)
            orphaned = run.job.status == JobStatus.RUNNING and run_id != active_run_id()
            if not orphaned or run_id == suspect:
                return self._record(run, interrupted=orphaned)
            suspect = run_id

    @staticmethod
    def _record(run: StoredRun, interrupted: bool = False) -> dict:
        job = run.job
        status = _RUN_STATUS.get(job.status, job.status.value)
        error = job.error
        if interrupted:  # stored as running, but nothing is running it: the process died
            status, error = "failed", _INTERRUPTED

        rows = {row.job_type: row for row in run.steps}
        steps = []
        for step in RunRecordService._leaves(get_execution(job.job_type).steps):
            row = rows.get(step.id)
            state = _STEP_STATUS.get(row.status, "waiting") if row else "waiting"
            if interrupted and state == "running":
                state = "failed"
            steps.append(
                {
                    "id": step.id,
                    "label": step.label,
                    "status": state,
                }
            )

        translation = run.translation
        result = job.result or {}
        page_count = (
            translation.total_pages
            if translation
            else result.get("pages_translated") or result.get("page_count")
        )
        progress = None
        if translation and Node.TRANSLATE_CONTENT.step.id in rows:
            progress = {
                "total": translation.total_pages,
                "completed": run.pages.get("completed", 0),
                "failed": run.pages.get("failed", 0),
            }

        changed = [
            row.updated_at for row in [job, *run.steps] if row.updated_at
        ]  # when a step last moved
        return {
            "thread_id": job.thread_id,
            "run_id": str(job.id),
            "status": status,
            "steps": steps,
            "progress": progress,
            "page_count": page_count,
            "result": job.result,
            "error": error,
            "created_at": job.created_at.timestamp(),
            "updated_at": max(changed, default=job.created_at).timestamp(),
        }

    @staticmethod
    def _leaves(steps: tuple[Step, ...]) -> list[Step]:
        return [
            leaf
            for step in steps
            for leaf in (RunRecordService._leaves(step.children) if step.children else [step])
        ]
