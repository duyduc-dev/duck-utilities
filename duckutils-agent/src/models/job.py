"""Generic background job, shared by every feature."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.db.session import Base

from .mixins import TimestampMixin, UserOwnedMixin


class JobSource(str, enum.Enum):
    """Who triggered the job."""

    USER = "user"
    SYSTEM = "system"


class JobStatus(str, enum.Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class Job(UserOwnedMixin, TimestampMixin, Base):
    """One unit of work. `job_type` names the owning feature."""

    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(
            "source <> 'USER' OR user_id IS NOT NULL", name="ck_jobs_user_source_has_user"
        ),
        Index("ix_jobs_user_id_created_at", "user_id", "created_at"),
        Index("ix_jobs_job_type_status", "job_type", "status"),
        Index("ix_jobs_thread_id", "thread_id"),
        Index("ix_jobs_parent_job_id", "parent_job_id", "step_order"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # Empty for a main job; set when this job is a step of another one
    parent_job_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("jobs.id", ondelete="CASCADE")
    )
    step_order: Mapped[int | None]
    job_type: Mapped[str] = mapped_column(String(50))
    # LangGraph thread, to find this job's checkpoints
    thread_id: Mapped[str | None] = mapped_column(String(64))
    source: Mapped[JobSource] = mapped_column(
        Enum(
            JobSource,
            name="job_source",
            create_type=False,
        )
    )
    status: Mapped[JobStatus] = mapped_column(
        Enum(
            JobStatus,
            name="job_status",
            create_type=False,
        ),
        default=JobStatus.PENDING,
    )
    payload: Mapped[dict] = mapped_column(JSONB, default=dict)
    result: Mapped[dict | None] = mapped_column(JSONB)
    error: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    steps: Mapped[list["Job"]] = relationship(
        "Job",
        order_by="Job.step_order",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
