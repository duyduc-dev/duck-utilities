"""Database queries for PDF translations."""
import uuid

from sqlalchemy import select, update

from src.db.session import get_db_context
from src.models import PDFTranslation, PDFTranslationPage


class PdfTranslationRepository:
    """Records a translation and the progress of each of its pages."""

    @staticmethod
    async def create_translation(pages: list[tuple[int, str]], **fields) -> uuid.UUID:
        """Add the translation and one `pending` row per (page_number, original_text)."""
        translation = PDFTranslation(id=uuid.uuid4(), total_pages=len(pages), **fields)
        async with get_db_context() as db:
            db.add(translation)
            await db.flush()  # the pages reference it
            db.add_all(
                PDFTranslationPage(translation_id=translation.id, page_number=number, original_text=text)
                for number, text in pages
            )
        return translation.id


    @staticmethod
    async def update_page(translation_id: uuid.UUID, page_number: int, status: str, **fields) -> None:
        async with get_db_context() as db:
            await db.execute(
                update(PDFTranslationPage)
                .where(PDFTranslationPage.translation_id == translation_id,
                       PDFTranslationPage.page_number == page_number)
                .values(status=status, **fields)
            )
            if status == "completed":
                await db.execute(
                    update(PDFTranslation).where(PDFTranslation.id == translation_id)
                    .values(processed_pages=PDFTranslation.processed_pages + 1)
                )


    @staticmethod
    async def close_unfinished_pages(translation_id: uuid.UUID) -> None:
        async with get_db_context() as db:
            await db.execute(
                update(PDFTranslationPage)
                .where(PDFTranslationPage.translation_id == translation_id,
                       PDFTranslationPage.status.in_(("pending", "running")))
                .values(status="cancelled")
            )


    @staticmethod
    async def set_output(translation_id: uuid.UUID, output_storage_key: str) -> None:
        async with get_db_context() as db:
            await db.execute(
                update(PDFTranslation).where(PDFTranslation.id == translation_id)
                .values(output_storage_key=output_storage_key)
            )


    @staticmethod
    async def completed_pages(job_id: str, owner_id: uuid.UUID | None, **same_input) -> dict[int, str]:
        """Translated pages of an earlier run, only if it had the same owner, file and languages."""
        query = (
            select(PDFTranslationPage.page_number, PDFTranslationPage.translated_text)
            .join(PDFTranslation, PDFTranslation.id == PDFTranslationPage.translation_id)
            .where(PDFTranslation.job_id == uuid.UUID(job_id), PDFTranslation.user_id == owner_id,
                   PDFTranslationPage.status == "completed")
        )
        for column, value in same_input.items():
            query = query.where(getattr(PDFTranslation, column) == value)
        async with get_db_context() as db:
            return {number: text or "" for number, text in await db.execute(query)}
