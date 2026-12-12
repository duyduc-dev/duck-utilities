"""Opens a web page in Chromium through the filtering proxy, for the services that read or capture it."""

import asyncio
from contextlib import asynccontextmanager
from typing import AsyncIterator

from playwright.async_api import (
    Error as PlaywrightError,
    Page,
    TimeoutError as PlaywrightTimeout,
)

from src.browser.filter_proxy import filter_proxy
from src.browser.pool import BrowserPool
from src.browser.request_guard import RequestGuard, UrlCheck
from src.core.errors import RenderError

_READABLE_TYPES = ("text/", "application/xhtml+xml", "application/xml", "application/json")


@asynccontextmanager
async def opened_page(
    pool: BrowserPool,
    url_check: UrlCheck,
    url: str,
    *,
    skip_media: bool,
) -> AsyncIterator[Page]:
    """The page at `url`, loaded and settled. Raises RenderError for a page that cannot be shown.

    `skip_media` leaves out images, media and fonts: the text does not need them, but a screenshot does.
    """
    if not await url_check(url):
        raise RenderError("this address is not on the public internet.")

    settings = pool.settings

    async with (
        filter_proxy(url_check, settings.allow_private_networks) as proxy,
        pool.context(
            viewport={"width": 1280, "height": 900},
            proxy={"server": proxy},
        ) as context,
    ):
        guard = RequestGuard(settings, url_check, skip_media=skip_media)
        await context.route("**/*", guard.handle)
        await context.route_web_socket("**/*", lambda socket: socket.close())

        page = await context.new_page()
        # a window the page opens is closed: only the page we were asked for is used
        context.on("page", lambda other: asyncio.create_task(other.close()) if other != page else None)

        # open the page, and refuse what is not a readable page
        try:
            response = await page.goto(
                url,
                wait_until="domcontentloaded",
                timeout=settings.navigation_timeout_seconds * 1000,
            )
        except PlaywrightTimeout:
            raise RenderError("the page took too long to load.", 504) from None
        except PlaywrightError as exc:
            message = str(exc).splitlines()[0]
            if "Download is starting" in message:
                raise RenderError("this is a file download (for example a PDF), not a web page.") from None
            if "ERR_BLOCKED_BY_CLIENT" in message:
                raise RenderError("this address is not on the public internet.") from None
            raise RenderError(message) from None

        if response is None:
            raise RenderError("the page did not answer.")
        if response.status >= 400:
            raise RenderError(f"the site answered HTTP {response.status}.")
        content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
        if content_type and not content_type.startswith(_READABLE_TYPES):
            raise RenderError(f"cannot read content of type '{content_type}'.")

        # let the page's own scripts finish building it
        try:
            await page.wait_for_load_state("networkidle", timeout=settings.settle_seconds * 1000)
        except PlaywrightTimeout:
            pass

        yield page
