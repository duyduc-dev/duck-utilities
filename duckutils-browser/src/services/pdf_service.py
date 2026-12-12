"""Prints a self-contained HTML document to a PDF."""

import re

from playwright.async_api import (
    Error as PlaywrightError,
    TimeoutError as PlaywrightTimeout,
)

from src.browser.pool import BrowserPool
from src.browser.request_guard import block_network
from src.core.config import Settings
from src.core.errors import RenderError
from src.services.pdf_styles import PDF_STYLES


class PdfService:
    def __init__(
        self,
        settings: Settings,
        pool: BrowserPool,
    ):
        self.settings = settings
        self.pool = pool

    async def to_pdf(self, html: str) -> bytes:
        """An A4 PDF of the document. The text stays real text, so it can be selected and searched."""
        try:
            # the HTML comes from a user: no scripts, nothing fetched; its images and fonts are inside it
            async with self.pool.context(java_script_enabled=False) as context:
                await context.route("**/*", block_network)

                # the page layout comes first, so the document's own styles can still refine it
                style = f"<style>{PDF_STYLES}</style>"
                has_head = re.search(r"<head[^>]*>", html, flags=re.IGNORECASE)
                styled_html = (
                    re.sub(r"(<head[^>]*>)", lambda match: match.group(1) + style, html, count=1, flags=re.IGNORECASE)
                    if has_head
                    else style + html
                )

                page = await context.new_page()
                await page.set_content(
                    styled_html,
                    wait_until="load",
                    timeout=self.settings.navigation_timeout_seconds * 1000,
                )
                await page.emulate_media(media="print")

                return await page.pdf(
                    format="A4",
                    print_background=True,
                    prefer_css_page_size=True,
                    tagged=True,
                    outline=True,
                )
        except (TimeoutError, PlaywrightTimeout):
            raise RenderError("the document took too long to print.", 504) from None
        except PlaywrightError as exc:
            raise RenderError(str(exc).splitlines()[0]) from None
