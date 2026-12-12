"""Reads a web page the way a person sees it, and gives its text."""

import asyncio
from dataclasses import dataclass
from urllib.parse import urlsplit

import trafilatura
from playwright.async_api import Error as PlaywrightError

from src.browser.network import is_public_url
from src.browser.page_session import opened_page
from src.browser.pool import BrowserPool
from src.browser.request_guard import UrlCheck
from src.core.config import Settings
from src.core.errors import RenderError

_MAX_HTML_CHARACTERS = 5_000_000
# below this, the article extractor probably dropped a page that is an app, not an article
_MIN_EXTRACTED_CHARACTERS = 200


@dataclass
class Rendered:
    url: str
    title: str
    text: str
    truncated: bool


async def _any_http_url(url: str) -> bool:
    return urlsplit(url).scheme in ("http", "https")


class RenderService:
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

    async def render(
        self,
        url: str,
        max_characters: int,
    ) -> Rendered:
        """The text of the page at `url`, with its scripts run, cut at `max_characters`."""
        settings = self.settings
        limit = min(max_characters, settings.max_characters)

        try:
            async with opened_page(self.pool, self.url_check, url, skip_media=True) as page:
                # scroll down for what loads only when it comes into view, until the page stops growing
                last_height = 0
                for _ in range(settings.max_scrolls):
                    height = await page.evaluate("() => document.documentElement.scrollHeight")
                    if height == last_height:
                        break
                    last_height = height
                    await page.evaluate("(y) => window.scrollTo(0, y)", height)
                    await page.wait_for_timeout(250)

                html = (await page.content())[:_MAX_HTML_CHARACTERS]
                title = await page.title()

                # the article text without menus and ads; extraction is CPU work on a large string
                text = await asyncio.to_thread(
                    trafilatura.extract,
                    html,
                    include_links=False,
                    include_comments=False,
                    favor_recall=True,
                ) or ""

                # a page that is an app (a dashboard, a reader) has no article: take what is on the screen
                if len(text) < _MIN_EXTRACTED_CHARACTERS:
                    try:
                        shown = await page.inner_text("body")
                    except PlaywrightError:
                        shown = ""
                    shown = "\n".join(line.strip() for line in shown.splitlines() if line.strip())
                    if len(shown) > len(text):
                        text = shown

                if not text.strip():
                    raise RenderError("no readable text on this page.")

                return Rendered(
                    url=page.url,
                    title=title,
                    text=text[:limit],
                    truncated=len(text) > limit,
                )
        except TimeoutError:
            raise RenderError("the page took too long to load.", 504) from None
        except PlaywrightError as exc:
            # the browser or the page went away in the middle of the job
            raise RenderError(str(exc).splitlines()[0]) from None
