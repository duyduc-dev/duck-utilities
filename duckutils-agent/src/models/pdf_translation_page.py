"""One page of a PDF translation."""

import uuid

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.db.session import Base

from .mixins import TimestampMixin


class PDFTranslationPage(TimestampMixin, Base):
    __tablename__ = "pdf_translation_pages"
    __table_args__ = (
        UniqueConstraint(
            "translation_id", "page_number", name="uq_pdf_translation_pages_translation_page"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    translation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pdf_translations.id", ondelete="CASCADE")
    )
    page_number: Mapped[int]
    original_text: Mapped[str | None] = mapped_column(Text)
    translated_text: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(50), default="pending")
    error: Mapped[str | None] = mapped_column(Text)
    processing_time_ms: Mapped[int | None]
