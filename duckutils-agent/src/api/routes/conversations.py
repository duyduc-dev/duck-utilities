"""Chat of the Chat screen and the CLI: one reply per call, from the history the caller sends."""

import uuid
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse

from src.api.deps import get_chat_reply_service, get_chat_run_service, get_user_id
from src.api.schemas import (
    BrowserResultRequest,
    ChatReplyRequest,
    ChatTitleRequest,
    MemoryEditRequest,
    ToolResultRequest,
)
from src.services.chat.memory_edit_service import MemoryEditFailed, edit_memory
from src.services.chat.reply_service import ChatReplyService
from src.services.chat.run_service import ChatRunService

router = APIRouter(tags=["conversations"])


@router.get("/chat/models")
async def list_models(
    user_id: Annotated[str | None, Query(max_length=255)] = None,
    service: ChatReplyService = Depends(get_chat_reply_service),
):
    """The models the agent offers; `default_id` is the one used when a request names none.

    `user_id` is the user the list is for: some models are offered only to some users.
    """
    return await service.models(user_id)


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


@router.post("/chat/conversations/{run_id}/tool-results", status_code=202)
async def submit_tool_result(
    run_id: uuid.UUID,
    req: ToolResultRequest,
    user_id: str = Depends(get_user_id),
    service: ChatRunService = Depends(get_chat_run_service),
):
    """The result of a `client_tool_call`; the reply that waits for it goes on in its own stream."""
    if not user_id:
        raise HTTPException(
            status_code=400,
            detail="X-User-Id is required",
        )
    outcome = service.submit_tool_result(
        user_id,
        str(run_id),
        req.call_id,
        req.status,
        req.content,
    )
    if outcome == "unknown":
        raise HTTPException(
            status_code=404,
            detail="No such tool call is waiting",
        )
    if outcome == "answered":
        raise HTTPException(
            status_code=409,
            detail="This tool call already has a result",
        )
    return {"status": "accepted"}


@router.post("/chat/browser-result", status_code=204)
async def submit_browser_result(
    req: BrowserResultRequest,
    user_id: str = Depends(get_user_id),
    service: ChatRunService = Depends(get_chat_run_service),
):
    """The result of a `browser_request`; the reply that waits for it goes on in its own stream."""
    if not user_id:
        raise HTTPException(
            status_code=400,
            detail="X-User-Id is required",
        )
    accepted = service.submit_browser_result(
        user_id,
        req.run_id,
        req.id,
        req.model_dump(
            by_alias=True,
            exclude={"run_id", "id"},
            exclude_none=True,
        ),
    )
    if not accepted:
        raise HTTPException(
            status_code=404,
            detail="No such browser request is waiting",
        )
    return Response(status_code=204)


@router.post("/chat/memory/edit")
async def edit_memory_documents(
    req: MemoryEditRequest,
    service: ChatReplyService = Depends(get_chat_reply_service),
):
    """The operations that carry out an instruction on the memory documents. Nothing is saved here."""
    try:
        return await edit_memory(
            service.llm,
            instruction=req.instruction,
            mode=req.mode,
            include_sensitive=req.include_sensitive,
            documents=[document.model_dump() for document in req.documents],
            model_id=req.model_id,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        )
    except MemoryEditFailed as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc),
        )


@router.post("/chat/conversations/title")
async def make_title(
    req: ChatTitleRequest,
    service: ChatReplyService = Depends(get_chat_reply_service),
):
    """A short title for a conversation, from its first message."""
    try:
        # a first message of only files is titled from the file names
        first_message = req.first_message
        if not first_message.strip():
            first_message = "Attached files: " + ", ".join(name[:100] for name in req.attachment_names)
        title = await service.title(first_message, req.model_id)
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
