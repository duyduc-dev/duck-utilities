"""The browser service: POST /api/v1/render gives the text of a web page, with its scripts run."""

import hmac
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from src.config import Settings, get_settings
from src.renderer import RenderError, Renderer

logging.basicConfig(level=logging.INFO)


class RenderRequest(BaseModel):
    url: str = Field(
        min_length=8,
        max_length=2000,
    )
    max_characters: int = Field(
        default=12000,
        ge=1000,
        le=40000,
    )


class RenderResponse(BaseModel):
    url: str
    title: str
    text: str
    truncated: bool


def create_app(
    settings: Settings | None = None,
    renderer: Renderer | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    renderer = renderer or Renderer(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        await renderer.start()
        yield
        await renderer.stop()

    app = FastAPI(
        title="DuckUtils Browser",
        lifespan=lifespan,
    )

    def check_key(x_api_key: str | None = Header(default=None)) -> None:
        if not settings.browser_api_key:
            return
        if not x_api_key or not hmac.compare_digest(x_api_key, settings.browser_api_key):
            raise HTTPException(status_code=401, detail="Invalid API key")

    @app.get("/health")
    async def health() -> dict:
        return {"status": "ok"}

    @app.post(
        "/api/v1/render",
        response_model=RenderResponse,
        dependencies=[Depends(check_key)],
    )
    async def render(request: RenderRequest):
        try:
            result = await renderer.render(request.url, request.max_characters)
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

    return app


app = create_app()
