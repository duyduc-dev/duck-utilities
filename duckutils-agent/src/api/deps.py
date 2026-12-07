"""API Dependencies."""
from fastapi import Depends, Header, HTTPException
from typing import Annotated

from src.services.chat_service import ChatService


async def get_user_id(x_user_id: Annotated[str | None, Header()] = None) -> str:
    """Extract user ID from header (for multi-tenancy)."""
    return x_user_id or "default"


async def get_chat_service() -> ChatService:
    """Get chat service from app state."""
    from src.main import app
    return app.state.chat_service