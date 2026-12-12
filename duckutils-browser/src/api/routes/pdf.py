"""Prints a document to a PDF."""

from fastapi import APIRouter, Depends, Response
from fastapi.responses import JSONResponse

from src.api.deps import get_pdf_service
from src.api.schemas import PdfRequest
from src.core.errors import RenderError
from src.services.pdf_service import PdfService

router = APIRouter(tags=["pdf"])


@router.post(
    "/pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def pdf(
    request: PdfRequest,
    service: PdfService = Depends(get_pdf_service),
):
    """A self-contained HTML document as a PDF."""
    try:
        content = await service.to_pdf(request.html)
    except RenderError as exc:
        return JSONResponse(
            status_code=exc.status,
            content={"error": str(exc)},
        )
    return Response(content=content, media_type="application/pdf")
