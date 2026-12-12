"""Renders a web page in headless Chromium, the way a person would see it, and returns its text."""

import asyncio
import logging
from dataclasses import dataclass
from typing import Awaitable, Callable
from urllib.parse import urljoin, urlsplit

import trafilatura
from playwright.async_api import (
    Browser,
    Error as PlaywrightError,
    Playwright,
    Route,
    TimeoutError as PlaywrightTimeout,
    async_playwright,
)

from src.config import Settings
from src.network import is_public_url

logger = logging.getLogger(__name__)

UrlCheck = Callable[[str], Awaitable[bool]]

# the text does not need them, and skipping them makes a page load much faster
_SKIPPED_RESOURCES = {"image", "media", "font"}
# not network requests: a page uses them for its own inline content
_LOCAL_SCHEMES = {"data", "blob", "about"}
_READABLE_TYPES = ("text/", "application/xhtml+xml", "application/xml", "application/json")
_MAX_HTML_CHARACTERS = 5_000_000
_REDIRECTS = {301, 302, 303, 307, 308}
_MAX_REDIRECTS = 5
# below this, the article extractor probably dropped a page that is an app, not an article
_MIN_EXTRACTED_CHARACTERS = 200

_BROWSER_ARGS = [
    # the container is the sandbox: Chromium's own needs privileges a container does not have
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--disable-extensions",
    "--mute-audio",
]


class RenderError(Exception):
    """A page that could not be read. The message is for the model that asked, so it says why."""

    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


@dataclass
class Rendered:
    url: str
    title: str
    text: str
    truncated: bool


async def _any_http_url(url: str) -> bool:
    return urlsplit(url).scheme in ("http", "https")


class Renderer:
    """One shared Chromium; every page gets a context of its own, so nothing is kept between pages."""

    def __init__(
        self,
        settings: Settings,
        url_check: UrlCheck | None = None,
    ):
        self.settings = settings
        self.url_check = url_check or (
            _any_http_url if settings.allow_private_networks else is_public_url
        )
        self.slots = asyncio.Semaphore(settings.max_concurrency)
        self.launching = asyncio.Lock()
        self.playwright: Playwright | None = None
        self.browser: Browser | None = None

    async def start(self) -> None:
        self.playwright = await async_playwright().start()
        await self._launch()

    async def stop(self) -> None:
        if self.browser:
            await self.browser.close()
        if self.playwright:
            await self.playwright.stop()

    async def _launch(self) -> None:
        assert self.playwright
        self.browser = await self.playwright.chromium.launch(args=_BROWSER_ARGS)

    async def render(
        self,
        url: str,
        max_characters: int,
    ) -> Rendered:
        if not await self.url_check(url):
            raise RenderError("this address is not on the public internet.")

        # a crashed Chromium is started again instead of failing every later page
        async with self.launching:
            if not self.browser or not self.browser.is_connected():
                logger.warning("browser_restarted")
                await self._launch()

        limit = min(max_characters, self.settings.max_characters)

        # waiting for a free slot does not count against the page's time
        async with self.slots:
            try:
                return await asyncio.wait_for(
                    self._render(url, limit),
                    timeout=self.settings.total_timeout_seconds,
                )
            except asyncio.TimeoutError:
                raise RenderError("the page took too long to load.", 504) from None

    async def _render(
        self,
        url: str,
        limit: int,
    ) -> Rendered:
        assert self.browser
        settings = self.settings
        context = await self.browser.new_context(
            accept_downloads=False,
            user_agent=settings.user_agent,
            viewport={"width": 1280, "height": 900},
            service_workers="block",
        )
        try:
            # decided once per site, not once per request: a page asks for hundreds
            verdicts: dict[str, bool] = {}
            requests_made = 0
            landed = {"url": url}

            async def handle(route: Route) -> None:
                nonlocal requests_made
                request = route.request
                parts = urlsplit(request.url)
                if parts.scheme in _LOCAL_SCHEMES:
                    await route.continue_()
                    return

                requests_made += 1
                if request.resource_type in _SKIPPED_RESOURCES or requests_made > settings.max_requests:
                    await route.abort()
                    return

                # Chromium follows a redirect by itself, without asking us, so we follow it here: every address
                # on the way, and the page's own requests too, are checked before anything is sent to them.
                current = request.url
                try:
                    for _ in range(_MAX_REDIRECTS + 1):
                        site = urlsplit(current)
                        site = f"{site.scheme}://{site.netloc}"
                        if site not in verdicts:
                            verdicts[site] = await self.url_check(current)
                        if not verdicts[site]:
                            await route.abort("blockedbyclient")
                            return

                        response = await route.fetch(
                            url=current,
                            max_redirects=0,
                        )
                        location = response.headers.get("location")
                        if response.status not in _REDIRECTS or not location:
                            break
                        current = urljoin(current, location)
                    else:
                        await route.abort()
                        return

                    # the page we were asked for may have moved: say where it is now
                    if request.is_navigation_request() and request.frame.parent_frame is None:
                        landed["url"] = current
                    await route.fulfill(response=response)
                except PlaywrightError:
                    await route.abort()

            await context.route("**/*", handle)
            await context.route_web_socket("**/*", lambda socket: socket.close())

            page = await context.new_page()
            # a window the page opens is closed: only the page we were asked for is read
            context.on("page", lambda other: asyncio.create_task(other.close()) if other != page else None)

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
            final_url = landed["url"]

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
                url=final_url,
                title=title,
                text=text[:limit],
                truncated=len(text) > limit,
            )
        except PlaywrightError as exc:
            # the browser or the page went away in the middle of the job
            raise RenderError(str(exc).splitlines()[0]) from None
        finally:
            await context.close()
