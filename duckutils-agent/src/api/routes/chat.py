"""Chat/Stream endpoint for starting agent runs."""
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from src.api.deps import get_chat_service, get_user_id
from src.api.schemas import ChatRequest
from src.services.chat_service import ChatService

router = APIRouter(tags=["chat"])


@router.post("/chat/stream")
async def chat_stream(
    req: ChatRequest,
    user_id: str = Depends(get_user_id),
    service: ChatService = Depends(get_chat_service),
):
    """Start a run and stream its progress as Server-Sent Events."""
    ctx = await service.start(user_id, req)
    position = getattr(ctx, "position", None)
    queue_headers = {"X-Queue-Position": str(position)} if position else {}
    return StreamingResponse(
        service.sse(ctx),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Thread-Id": ctx.thread_id,
            "X-Run-Id": ctx.run_id,
            "X-Run-Status": "queued" if position else "running",
            **queue_headers,
        },
    )