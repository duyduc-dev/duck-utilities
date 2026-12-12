"""The tool a model calls to read a web page.

The page is opened in a real browser by the browser service (duckutils-browser), so a page built by
JavaScript is read as a person sees it. The service also decides which addresses may be reached: the
model chooses the URL, and it must never be able to reach the servers of our own network.
"""

import httpx
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.clients.browser_client import BrowserClient, BrowserServiceError
from src.core.config import Settings, get_settings
from src.tools.registry import register


class FetchUrlInput(BaseModel):
    url: str = Field(
        min_length=8,
        max_length=2000,
        description="Full http(s) URL of the page to read",
    )
    max_characters: int = Field(
        default=12000,
        ge=1000,
        le=40000,
        description="Longest text to return; the rest is cut",
    )


class FetchUrlTool(BaseTool):
    name: str = "fetch_url"
    description: str = (
        "Open a web page in a real browser, with its scripts run, and return its main text. Use it on "
        "URLs from web_search, or a URL the user gave. It reads pages that are built by JavaScript, "
        "but not PDFs, and not pages that need a login."
    )
    args_schema: type[BaseModel] = FetchUrlInput
    # a page can take a while: longer than the browser service's own limit
    metadata: dict = {"timeout_seconds": 70}
    settings: Settings | None = None
    transport: httpx.AsyncBaseTransport | None = None

    async def _arun(self, url: str, max_characters: int = 12000) -> str:
        settings = self.settings or get_settings()

        try:
            page = await BrowserClient(settings, self.transport).render(url, max_characters)
        except BrowserServiceError as exc:
            reason = str(exc)
            # a page that has pictures but no text can still be read by looking at it
            if "no readable text" in reason and "view_page" in settings.chat_tool_names:
                reason += " The text may be drawn as pictures: call view_page to look at the page instead."
            return f"Error: {reason}"

        text = f"{page['title']}\n{page['url']}\n\n{page['text']}"
        if page["truncated"]:
            text += "\n\n[Cut: the page has more text.]"
        return text

    def _run(self, *args, **kwargs) -> str:
        raise NotImplementedError("use ainvoke")


register(FetchUrlTool())
