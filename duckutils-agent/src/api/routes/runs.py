"""Run management endpoints."""

from fastapi import APIRouter, Depends, HTTPException

from src.api.deps import get_chat_service, get_user_id
from src.api.schemas import RunRecord
from src.services.chat_service import ChatService

router = APIRouter(tags=["runs"])


@router.get("/runs/{thread_id}", response_model=RunRecord)
async def get_run(
    thread_id: str,
    user_id: str = Depends(get_user_id),
    service: ChatService = Depends(get_chat_service),
):
    """Get the latest run of the thread."""
    record = await service.get_run(user_id, thread_id)
    if record is None:
        raise HTTPException(
            status_code=404,
            detail="Run not found",
        )
    return record


@router.post("/runs/{thread_id}/cancel", status_code=202)
async def cancel_run(
    thread_id: str,
    user_id: str = Depends(get_user_id),
    service: ChatService = Depends(get_chat_service),
):
    """Cancel the run in progress on this thread."""
    if not await service.cancel(user_id, thread_id):
        raise HTTPException(
            status_code=404,
            detail="No run in progress on this thread",
        )
    return {"status": "cancelling"}
