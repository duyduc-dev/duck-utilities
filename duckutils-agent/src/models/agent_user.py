"""App user as known to the agent service."""

import uuid

from sqlalchemy import String, true
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.db.session import Base

from .mixins import TimestampMixin


class AgentUser(TimestampMixin, Base):
    __tablename__ = "agent_users"

    # Referenced by the user_id column of the other tables
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # The app's own user id, as sent in the X-User-Id header
    user_id: Mapped[str] = mapped_column(String(255), unique=True)
    email: Mapped[str | None] = mapped_column(String(255))
    display_name: Mapped[str | None] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(server_default=true())
    preferences: Mapped[dict] = mapped_column(JSONB, default=dict)
