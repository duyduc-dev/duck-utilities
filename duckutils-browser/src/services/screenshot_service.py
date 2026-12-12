"""Takes a picture of a web page, the way a person would see it in a browser window."""

import asyncio
from dataclasses import dataclass
from urllib.parse import urlsplit

from playwright.async_api import Error as PlaywrightError

from src.browser.network import is_public_url
from src.browser.page_session import opened_page
from src.browser.pool import BrowserPool
from src.browser.request_guard import UrlCheck
from src.core.config import Settings
from src.core.errors import RenderError

# a full page can be very long: the picture is cut here, so it stays small enough to send and to read
_MAX_FULL_PAGE_HEIGHT = 6000
_VIEWPORT_WIDTH = 1280
_VIEWPORT_HEIGHT = 900


@dataclass
class Screenshot:
    content: bytes
    # the height of the whole page, so a caller that reads it slice by slice knows where to go on
    page_height: int


async def _any_http_url(url: str) -> bool:
    return urlsplit(url).scheme in ("http", "https")


class ScreenshotService:
    def __init__(
        self,
        settings: Settings,
        pool: BrowserPool,
        url_check: UrlCheck | None = None,
    ):
        self.settings = settings
        self.pool = pool
        self.url_check = url_check or (
            _any_http_url if settings.allow_private_networks else is_public_url
        )

    async def capture(
        self,
        url: str,
        full_page: bool,
        offset: int | None = None,
    ) -> Screenshot:
        """A PNG of the page at `url`: the first screen, the whole page up to a height limit, or with `offset`
        the one screen that starts that many pixels from the top (to read a long page slice by slice)."""
        try:
            async with opened_page(self.pool, self.url_check, url, skip_media=False) as page:
                # let the pictures finish loading before the picture is taken
                await page.evaluate(
                    "() => Promise.all([...document.images].filter(i => !i.complete).map(i => "
                    "new Promise(done => { i.onload = i.onerror = done; setTimeout(done, 3000); })))"
                )
                page_height = await page.evaluate("() => document.documentElement.scrollHeight")

                if offset is not None:
                    if offset >= page_height:
                        raise RenderError(f"the page is only {page_height}px tall: there is nothing below {offset}px.")
                    content = await page.screenshot(
                        type="png",
                        full_page=True,
                        clip={
                            "x": 0,
                            "y": offset,
                            "width": _VIEWPORT_WIDTH,
                            "height": min(_VIEWPORT_HEIGHT, page_height - offset),
                        },
                    )
                elif full_page:
                    content = await page.screenshot(
                        type="png",
                        full_page=True,
                        clip={
                            "x": 0,
                            "y": 0,
                            "width": _VIEWPORT_WIDTH,
                            "height": min(page_height, _MAX_FULL_PAGE_HEIGHT),
                        },
                    )
                else:
                    content = await page.screenshot(type="png")

                return Screenshot(content, page_height)
        except (TimeoutError, asyncio.TimeoutError):
            raise RenderError("the page took too long to capture.", 504) from None
        except PlaywrightError as exc:
            raise RenderError(str(exc).splitlines()[0]) from None
