"""Reads a web page."""

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from src.api.deps import get_render_service
from src.api.schemas import RenderRequest, RenderResponse
from src.core.errors import RenderError
from src.services.render_service import RenderService

router = APIRouter(tags=["render"])


@router.post(
    "/render",
    response_model=RenderResponse,
)
async def render(
    request: RenderRequest,
    service: RenderService = Depends(get_render_service),
):
    """The text of a web page, with its scripts run."""
    try:
        result = await service.render(request.url, request.max_characters)
    except RenderError as exc:
        return JSONResponse(
            status_code=exc.status,
            content={"error": str(exc)},
        )
    return RenderResponse(
        url=result.url,
        title=result.title,
        text=result.text,
        truncated=result.truncated,
    )
