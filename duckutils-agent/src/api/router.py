"""API Router for PDF Translation Agent."""
from fastapi import APIRouter

from src.api.routes import chat, health, runs, workflows

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(chat.router)
api_router.include_router(runs.router)
api_router.include_router(workflows.router)