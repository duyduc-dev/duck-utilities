"""API dependencies."""

import hmac
from typing import Annotated

from fastapi import Header, HTTPException, Request

from src.services.image_service import ImageService
from src.services.pdf_service import PdfService
from src.services.render_service import RenderService
from src.services.screenshot_service import ScreenshotService


def get_render_service(request: Request) -> RenderService:
    return request.app.state.render_service


def get_image_service(request: Request) -> ImageService:
    return request.app.state.image_service


def get_pdf_service(request: Request) -> PdfService:
    return request.app.state.pdf_service


def get_screenshot_service(request: Request) -> ScreenshotService:
    return request.app.state.screenshot_service


def require_api_key(
    request: Request,
    x_api_key: Annotated[str | None, Header()] = None,
) -> None:
    """Reject callers without BROWSER_API_KEY. No check while the key is empty."""
    expected = request.app.state.settings.browser_api_key
    if expected and not (x_api_key and hmac.compare_digest(x_api_key, expected)):
        raise HTTPException(status_code=401, detail="Invalid API key")
