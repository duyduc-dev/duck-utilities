"""Prints a document to a PDF, through the browser service."""

import httpx
from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from src.core.config import get_settings

router = APIRouter(tags=["documents"])


class PdfRequest(BaseModel):
    html: str = Field(
        min_length=1,
        max_length=8_000_000,
    )


@router.post(
    "/documents/pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def document_to_pdf(request: PdfRequest):
    """The document (a self-contained HTML page) as a PDF."""
    settings = get_settings()
    headers = {"X-API-Key": settings.browser_service_api_key} if settings.browser_service_api_key else {}

    try:
        async with httpx.AsyncClient(
            base_url=settings.browser_service_url,
            timeout=settings.browser_service_timeout_seconds,
            headers=headers,
        ) as client:
            response = await client.post(
                "/api/v1/pdf",
                json=request.model_dump(),
            )
    except httpx.ConnectError:
        raise HTTPException(
            status_code=503,
            detail="The browser service is not reachable",
        ) from None
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc) or type(exc).__name__,
        ) from None

    if response.is_error:
        try:
            reason = response.json()["error"]
        except (ValueError, KeyError, TypeError):
            reason = f"The browser service answered HTTP {response.status_code}"
        raise HTTPException(
            status_code=502 if response.status_code == 401 else response.status_code,
            detail=reason,
        )

    return Response(
        content=response.content,
        media_type="application/pdf",
    )
