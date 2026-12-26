"""The browser service: POST /api/v1/render gives the text of a web page, with its scripts run.
POST /api/v1/pdf prints a self-contained HTML document to a PDF.
POST /api/v1/image draws SVG or HTML code to a PNG (no scripts, no network).
POST /api/v1/screenshot gives a PNG picture of a web page."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from src.api.router import api_router
from src.browser.pool import BrowserPool
from src.core.config import Settings, get_settings
from src.services.image_service import ImageService
from src.services.pdf_service import PdfService
from src.services.render_service import RenderService
from src.services.screenshot_service import ScreenshotService

logging.basicConfig(level=logging.INFO)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    pool = BrowserPool(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        await pool.start()
        yield
        await pool.stop()

    app = FastAPI(
        title="DuckUtils Browser",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.render_service = RenderService(settings, pool)
    app.state.image_service = ImageService(settings, pool)
    app.state.pdf_service = PdfService(settings, pool)
    app.state.screenshot_service = ScreenshotService(settings, pool)
    app.include_router(api_router)

    return app


app = create_app()
