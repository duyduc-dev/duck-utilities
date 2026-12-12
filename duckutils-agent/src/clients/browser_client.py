"""HTTP calls to the browser service (duckutils-browser), which opens web pages in a real Chromium."""

import httpx

from src.core.config import Settings

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_MAX_IMAGE_BYTES = 10_000_000


class BrowserServiceError(Exception):
    """Why the browser service could not do the job. The message is for the model that asked, so it says why."""


class BrowserClient:
    """Call from outside: render, screenshot. Both raise BrowserServiceError."""

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self._settings = settings
        self._transport = transport  # for tests

    async def render(
        self,
        url: str,
        max_characters: int,
    ) -> dict:
        """The page as {url, title, text, truncated}: its text, with its scripts run."""
        response = await self._post(
            "/api/v1/render",
            {
                "url": url,
                "max_characters": max_characters,
            },
        )
        return response.json()

    async def screenshot(
        self,
        url: str,
        *,
        full_page: bool = False,
        offset: int | None = None,
    ) -> tuple[bytes, int | None]:
        """A PNG of the page, and the height in pixels of the whole page (None if the service did not say)."""
        body: dict = {
            "url": url,
            "full_page": full_page,
        }
        if offset is not None:
            body["offset"] = offset
        response = await self._post("/api/v1/screenshot", body)

        content = response.content
        if len(content) > _MAX_IMAGE_BYTES:
            raise BrowserServiceError("the screenshot is too large.")
        # the bytes decide the type, not the header
        if not content.startswith(_PNG_SIGNATURE):
            raise BrowserServiceError("the browser service did not return a picture.")

        height = response.headers.get("x-page-height", "")
        return content, int(height) if height.isdigit() else None

    async def _post(self, path: str, body: dict) -> httpx.Response:
        settings = self._settings
        headers = {"X-API-Key": settings.browser_service_api_key} if settings.browser_service_api_key else {}

        try:
            async with httpx.AsyncClient(
                base_url=settings.browser_service_url,
                timeout=settings.browser_service_timeout_seconds,
                headers=headers,
                transport=self._transport,
            ) as client:
                response = await client.post(path, json=body)
        except httpx.ConnectError:
            raise BrowserServiceError("the browser service is not reachable, so this page cannot be opened now.") from None
        except httpx.HTTPError as exc:
            raise BrowserServiceError(f"{str(exc) or type(exc).__name__}.") from None

        if response.status_code == 401:
            raise BrowserServiceError("the browser service refused the agent's key.")
        if response.is_error:
            try:
                reason = response.json()["error"]
            except (ValueError, KeyError, TypeError):
                reason = f"the browser service answered HTTP {response.status_code}"
            raise BrowserServiceError(reason)
        return response
