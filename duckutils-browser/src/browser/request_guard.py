"""Checks routed requests and skips resources not needed to extract text."""

from typing import Awaitable, Callable
from urllib.parse import urlsplit

from playwright.async_api import Route

from src.core.config import Settings

UrlCheck = Callable[[str], Awaitable[bool]]

# the text does not need them, and skipping them makes a page load much faster
_SKIPPED_RESOURCES = {"image", "media", "font"}
# not network requests: a page uses them for its own inline content
LOCAL_SCHEMES = {"data", "blob", "about"}


class RequestGuard:
    """Checks routed requests; the proxy also checks connections made by redirects."""

    def __init__(
        self,
        settings: Settings,
        url_check: UrlCheck,
        skip_media: bool = True,
    ):
        self.settings = settings
        self.url_check = url_check
        self.skip_media = skip_media
        # decided once per site, not once per request: a page asks for hundreds
        self.verdicts: dict[str, bool] = {}
        self.requests_made = 0

    async def handle(self, route: Route) -> None:
        request = route.request

        if urlsplit(request.url).scheme in LOCAL_SCHEMES:
            await route.continue_()
            return

        self.requests_made += 1
        too_many_requests = self.requests_made > self.settings.max_requests
        is_skipped = self.skip_media and request.resource_type in _SKIPPED_RESOURCES
        if is_skipped or too_many_requests:
            await route.abort()
            return

        parts = urlsplit(request.url)
        site = f"{parts.scheme}://{parts.netloc}"
        if site not in self.verdicts:
            self.verdicts[site] = await self.url_check(request.url)
        if not self.verdicts[site]:
            await route.abort("blockedbyclient")
            return
        await route.continue_()


async def block_network(route: Route) -> None:
    """For a document that has everything inside it: only inline content is allowed."""
    if urlsplit(route.request.url).scheme in LOCAL_SCHEMES:
        await route.continue_()
    else:
        await route.abort()

