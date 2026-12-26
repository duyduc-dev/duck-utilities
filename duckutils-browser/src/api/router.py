"""API router of the browser service."""

from fastapi import APIRouter, Depends

from src.api.deps import require_api_key
from src.api.routes import health, image, pdf, render, screenshot

api_router = APIRouter()
protected = [Depends(require_api_key)]
api_router.include_router(health.router)
api_router.include_router(render.router, prefix="/api/v1", dependencies=protected)
api_router.include_router(pdf.router, prefix="/api/v1", dependencies=protected)
api_router.include_router(image.router, prefix="/api/v1", dependencies=protected)
api_router.include_router(screenshot.router, prefix="/api/v1", dependencies=protected)
