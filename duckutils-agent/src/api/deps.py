"""API Dependencies."""

import hmac

from fastapi import Depends, Header, HTTPException
from typing import Annotated

from src.core.config import get_settings
from src.services.chat.herdr_chat_service import HerdrChatService
from src.services.chat.reply_service import ChatReplyService
from src.services.chat.run_service import ChatRunService
from src.services.chat_service import ChatService


async def get_user_id(
    x_user_id: Annotated[str | None, Header(max_length=255)] = None,
) -> str | None:
    """The app's user id. None means the system is calling, not a user."""
    return x_user_id or None


async def get_chat_service() -> ChatService:
    """Get chat service from app state."""
    from src.main import app

    return app.state.chat_service


async def get_chat_run_service() -> ChatRunService:
    from src.main import app

    return app.state.chat_run_service


async def get_chat_reply_service() -> ChatReplyService:
    from src.main import app

    return app.state.chat_reply_service


async def get_herdr_chat_service() -> HerdrChatService:
    from src.main import app

    return app.state.herdr


def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Reject callers without INTERNAL_API_KEY. No check while the key is empty."""
    expected = get_settings().internal_api_key
    if expected and not hmac.compare_digest((x_api_key or "").encode(), expected.encode()):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing API key",
        )
