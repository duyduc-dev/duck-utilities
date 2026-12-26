"""Draws a picture from code."""

from fastapi import APIRouter, Depends, Response
from fastapi.responses import JSONResponse

from src.api.deps import get_image_service
from src.api.schemas import ImageRequest
from src.core.errors import RenderError
from src.services.image_service import ImageService

router = APIRouter(tags=["image"])


@router.post(
    "/image",
    response_class=Response,
    responses={200: {"content": {"image/png": {}}}},
)
async def image(
    request: ImageRequest,
    service: ImageService = Depends(get_image_service),
):
    """A PNG drawn from SVG or self-contained HTML code. Scripts do not run and nothing is fetched."""
    try:
        content = await service.draw(
            request.code,
            request.format,
            request.width,
            request.height,
            request.transparent,
        )
    except RenderError as exc:
        return JSONResponse(
            status_code=exc.status,
            content={"error": str(exc)},
        )
    return Response(content=content, media_type="image/png")
