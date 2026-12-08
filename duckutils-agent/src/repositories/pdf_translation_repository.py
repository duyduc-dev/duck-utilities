"""Database queries for PDF translations."""

import uuid

from sqlalchemy import or_, select, update

from src.db.session import get_db_context
from src.models import Job, PDFTranslation, PDFTranslationPage

_MAX_RETRY_CHAIN = 10


class PdfTranslationRepository:
    """Records a translation and the progress of each of its pages."""

    @staticmethod
    async def create_translation(pages: list[tuple[int, str]], **fields) -> uuid.UUID:
        """Add the translation and one `pending` row per (page_number, original_text)."""
        translation = PDFTranslation(
            id=uuid.uuid4(),
            total_pages=len(pages),
            **fields,
        )
        async with get_db_context() as db:
            db.add(translation)
            await db.flush()  # the pages reference it
            db.add_all(
                PDFTranslationPage(
                    translation_id=translation.id,
                    page_number=number,
                    original_text=text,
                )
                for number, text in pages
            )
        return translation.id

    @staticmethod
    async def update_page(
        translation_id: uuid.UUID,
        page_number: int,
        status: str,
        **fields,
    ) -> None:
        async with get_db_context() as db:
            await db.execute(
                update(PDFTranslationPage)
                .where(
                    PDFTranslationPage.translation_id == translation_id,
                    PDFTranslationPage.page_number == page_number,
                )
                .values(status=status, **fields)
            )
            if status == "completed":
                await db.execute(
                    update(PDFTranslation)
                    .where(PDFTranslation.id == translation_id)
                    .values(processed_pages=PDFTranslation.processed_pages + 1)
                )

    @staticmethod
    async def close_unfinished_pages(translation_id: uuid.UUID) -> None:
        async with get_db_context() as db:
            await db.execute(
                update(PDFTranslationPage)
                .where(
                    PDFTranslationPage.translation_id == translation_id,
                    PDFTranslationPage.status.in_(("pending", "running")),
                )
                .values(status="cancelled")
            )

    @staticmethod
    async def set_output(translation_id: uuid.UUID, output_storage_key: str) -> None:
        async with get_db_context() as db:
            await db.execute(
                update(PDFTranslation)
                .where(PDFTranslation.id == translation_id)
                .values(output_storage_key=output_storage_key)
            )

    @staticmethod
    async def completed_pages(
        retry_of: str, owner_id: uuid.UUID | None, **same_input
    ) -> dict[int, str]:
        """Translated pages of an earlier run, only if it had the same owner, file and languages.

        `retry_of` is the thread id of that run, or its run id. If it was itself a retry, the runs
        before it count too: it may have stopped before saving the pages it was given.
        """
        pages: dict[int, str] = {}
        seen: set[str] = set()
        async with get_db_context() as db:
            while retry_of and retry_of not in seen and len(seen) < _MAX_RETRY_CHAIN:
                seen.add(retry_of)
                earlier = Job.thread_id == retry_of
                try:
                    earlier = or_(earlier, Job.id == uuid.UUID(retry_of))
                except ValueError:
                    pass  # a thread id that is not a UUID
                query = (
                    select(PDFTranslationPage.page_number, PDFTranslationPage.translated_text)
                    .join(PDFTranslation, PDFTranslation.id == PDFTranslationPage.translation_id)
                    .join(Job, Job.id == PDFTranslation.job_id)
                    .where(
                        earlier,
                        PDFTranslation.user_id == owner_id,
                        PDFTranslationPage.status == "completed",
                    )
                    .order_by(Job.created_at.desc())
                )
                for column, value in same_input.items():
                    query = query.where(getattr(PDFTranslation, column) == value)
                for number, text in await db.execute(query):
                    pages.setdefault(number, text or "")  # the newest translation of a page wins
                payload = await db.scalar(
                    select(Job.payload)
                    .where(earlier, Job.user_id == owner_id, Job.parent_job_id.is_(None))
                    .order_by(Job.created_at.desc())
                    .limit(1)
                )
                retry_of = (payload or {}).get("retry_of")
        return pages
