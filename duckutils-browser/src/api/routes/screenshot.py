"""Takes a picture of a web page."""

from fastapi import APIRouter, Depends, Response
from fastapi.responses import JSONResponse

from src.api.deps import get_screenshot_service
from src.api.schemas import ScreenshotRequest
from src.core.errors import RenderError
from src.services.screenshot_service import ScreenshotService

router = APIRouter(tags=["screenshot"])


@router.post(
    "/screenshot",
    response_class=Response,
    responses={200: {"content": {"image/png": {}}}},
)
async def screenshot(
    request: ScreenshotRequest,
    service: ScreenshotService = Depends(get_screenshot_service),
):
    """A PNG of a web page: the first screen, the whole page (up to a height limit) with `full_page`, or the
    screen at `offset`. The height of the whole page is in the X-Page-Height header."""
    try:
        picture = await service.capture(request.url, request.full_page, request.offset)
    except RenderError as exc:
        return JSONResponse(
            status_code=exc.status,
            content={"error": str(exc)},
        )
    return Response(
        content=picture.content,
        media_type="image/png",
        headers={"X-Page-Height": str(picture.page_height)},
    )
