"""API Router for PDF Translation Agent."""

from fastapi import APIRouter, Depends

from src.api.deps import require_api_key
from src.api.routes import (
    chat,
    claude_agents,
    conversations,
    documents,
    health,
    runs,
    workflows,
)

api_router = APIRouter()
protected = [Depends(require_api_key)]
api_router.include_router(health.router)
api_router.include_router(chat.router, dependencies=protected)
api_router.include_router(claude_agents.router, dependencies=protected)
api_router.include_router(conversations.router, dependencies=protected)
api_router.include_router(documents.router, dependencies=protected)
api_router.include_router(runs.router, dependencies=protected)
api_router.include_router(workflows.router, dependencies=protected)
