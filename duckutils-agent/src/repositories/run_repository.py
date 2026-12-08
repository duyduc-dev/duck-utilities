"""Database queries for the stored record of a run."""

from dataclasses import dataclass, field

from sqlalchemy import func, select

from src.db.session import get_db_context
from src.models import AgentUser, Job, PDFTranslation, PDFTranslationPage


@dataclass
class StoredRun:
    job: Job
    steps: list[Job] = field(default_factory=list)
    translation: PDFTranslation | None = None
    pages: dict[str, int] = field(default_factory=dict)  # page status -> number of pages


class RunRepository:
    async def latest(self, thread_id: str, app_user_id: str | None) -> StoredRun | None:
        """The newest run of a thread. With a user id, only if that user started it."""
        query = (
            select(Job)
            .where(Job.thread_id == thread_id, Job.parent_job_id.is_(None))
            .order_by(Job.created_at.desc())
            .limit(1)
        )
        if app_user_id:
            query = query.join(AgentUser, AgentUser.id == Job.user_id).where(
                AgentUser.user_id == app_user_id
            )
        async with get_db_context() as db:
            job = await db.scalar(query)
            if job is None:
                return None
            run = StoredRun(job)
            run.steps = list(
                await db.scalars(
                    select(Job).where(Job.parent_job_id == job.id).order_by(Job.step_order)
                )
            )
            run.translation = await db.scalar(
                select(PDFTranslation).where(PDFTranslation.job_id == job.id)
            )
            if run.translation is not None:
                rows = await db.execute(
                    select(PDFTranslationPage.status, func.count())
                    .where(PDFTranslationPage.translation_id == run.translation.id)
                    .group_by(PDFTranslationPage.status)
                )
                run.pages = {str(getattr(status, "value", status)): count for status, count in rows}
            db.expunge_all()  # read after the session is closed
        return run
