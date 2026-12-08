"""Records one run in `jobs`: a main job, plus one sub job per step."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from src.db.session import get_db_context
from src.models import AgentUser, Job, JobSource, JobStatus


def _now() -> datetime:
    return datetime.now(timezone.utc)


class JobRecorder:
    def __init__(self, job_id: uuid.UUID, thread_id: str, owner_id: uuid.UUID | None) -> None:
        self.job_id = job_id
        self.thread_id = thread_id
        self.owner_id = owner_id  # agent_users.id; None = started by the system
        self.source = JobSource.USER if owner_id else JobSource.SYSTEM
        self._step_order = 0
        self._steps: dict[str, uuid.UUID] = {}

    @classmethod
    async def start(
        cls,
        job_id: uuid.UUID,
        job_type: str,
        thread_id: str,
        app_user_id: str | None,
        payload: dict,
    ) -> "JobRecorder":
        async with get_db_context() as db:
            owner_id = None
            if app_user_id:
                await db.execute(
                    insert(AgentUser)
                    .values(user_id=app_user_id)
                    .on_conflict_do_nothing(index_elements=["user_id"])
                )
                owner_id = await db.scalar(
                    select(AgentUser.id).where(AgentUser.user_id == app_user_id)
                )
            recorder = cls(job_id, thread_id, owner_id)
            db.add(recorder._job(job_id, job_type, payload=payload))
        return recorder

    def _job(self, job_id: uuid.UUID, job_type: str, **fields) -> Job:
        return Job(
            id=job_id,
            job_type=job_type,
            thread_id=self.thread_id,
            user_id=self.owner_id,
            source=self.source,
            status=JobStatus.RUNNING,
            started_at=_now(),
            **fields,
        )

    async def step_started(self, step_id: str) -> None:
        self._step_order += 1
        job_id = self._steps[step_id] = uuid.uuid4()
        async with get_db_context() as db:
            db.add(
                self._job(
                    job_id,
                    step_id,
                    parent_job_id=self.job_id,
                    step_order=self._step_order,
                )
            )

    async def step_finished(
        self, step_id: str, status: JobStatus, error: str | None = None
    ) -> None:
        async with get_db_context() as db:
            await db.execute(
                update(Job)
                .where(Job.id == self._steps[step_id])
                .values(status=status, error=error, completed_at=_now())
            )

    async def finish(
        self, status: JobStatus, result: dict | None = None, error: str | None = None
    ) -> None:
        async with get_db_context() as db:
            # A step still running here was interrupted
            await db.execute(
                update(Job)
                .where(Job.parent_job_id == self.job_id, Job.status == JobStatus.RUNNING)
                .values(status=status, completed_at=_now())
            )
            await db.execute(
                update(Job)
                .where(Job.id == self.job_id)
                .values(
                    status=status,
                    result=result,
                    error=error,
                    completed_at=_now(),
                )
            )
