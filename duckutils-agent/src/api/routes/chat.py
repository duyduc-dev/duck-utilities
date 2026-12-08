"""Chat/Stream endpoint for starting agent runs."""

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse

from src.api.deps import get_chat_service, get_user_id
from src.api.schemas import ChatRequest
from src.services.chat_service import ChatService

router = APIRouter(tags=["chat"])


@router.post("/chat/stream")
async def chat_stream(
    req: ChatRequest,
    user_id: str = Depends(get_user_id),
    service: ChatService = Depends(get_chat_service),
    accept: str = Header(default=""),
):
    """Start a run and stream its progress as Server-Sent Events.

    The run continues if the stream is closed. A caller that only wants to start it sends
    `Accept: application/json` and gets 202 with the ids.
    """
    try:
        ctx = await service.start(user_id, req)
    except ValueError as exc:
        raise HTTPException(
            status_code=409 if str(exc) == "Run in progress" else 400,
            detail=str(exc),
        )
    headers = {
        "X-Thread-Id": ctx.thread_id,
        "X-Run-Id": ctx.run_id,
        "X-Run-Status": "running",
    }
    if "application/json" in accept and "text/event-stream" not in accept:
        return JSONResponse(
            {
                "thread_id": ctx.thread_id,
                "run_id": ctx.run_id,
                "status": "running",
            },
            status_code=202,
            headers=headers,
        )
    return StreamingResponse(
        service.sse(ctx),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            **headers,
        },
    )
