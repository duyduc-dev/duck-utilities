"""Chat of the Chat screen: one reply per call, from the history the caller sends."""

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from src.api.deps import get_chat_reply_service, get_chat_run_service, get_user_id
from src.api.schemas import ChatReplyRequest, ChatTitleRequest
from src.services.chat.reply_service import ChatReplyService
from src.services.chat.run_service import ChatRunService

router = APIRouter(tags=["conversations"])


@router.get("/chat/models")
async def list_models(service: ChatReplyService = Depends(get_chat_reply_service)):
    """The models the agent offers; `default_id` is the one used when a request names none."""
    return await service.models()


@router.post("/chat/conversations/stream")
async def stream_reply(
    req: ChatReplyRequest,
    user_id: str = Depends(get_user_id),
    service: ChatRunService = Depends(get_chat_run_service),
):
    """Answer the last message and stream the reply as Server-Sent Events.

    Closing the connection stops the reply.
    """
    payload = req.model_dump(exclude={"run_id"})
    try:
        events = await service.start(user_id, req.run_id, payload)
    except ValueError as exc:
        raise HTTPException(
            status_code=409 if str(exc) == "Run in progress" else 400,
            detail=str(exc),
        )
    return StreamingResponse(
        service.sse(events, req.run_id, payload),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Run-Id": str(req.run_id),
        },
    )


@router.post("/chat/conversations/title")
async def make_title(
    req: ChatTitleRequest,
    service: ChatReplyService = Depends(get_chat_reply_service),
):
    """A short title for a conversation, from its first message."""
    try:
        title = await service.title(req.first_message, req.model_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc) or type(exc).__name__,
        )
    return {"title": title}
