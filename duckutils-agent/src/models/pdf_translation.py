"""PDF translation details for a job."""

import uuid

from sqlalchemy import BigInteger, Index, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.db.session import Base

from .mixins import UserOwnedMixin


class PDFTranslation(UserOwnedMixin, Base):
    __tablename__ = "pdf_translations"
    __table_args__ = (Index("ix_pdf_translations_user_id", "user_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # Plain reference to jobs.id, no foreign key
    job_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), unique=True)
    source_language: Mapped[str] = mapped_column(String(10), default="en")
    target_language: Mapped[str] = mapped_column(String(10), default="vi")
    original_filename: Mapped[str] = mapped_column(String(512))
    file_size_bytes: Mapped[int] = mapped_column(BigInteger)
    total_pages: Mapped[int] = mapped_column(default=0)
    processed_pages: Mapped[int] = mapped_column(default=0)
    storage_bucket: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(512))
    output_storage_key: Mapped[str | None] = mapped_column(String(512))
