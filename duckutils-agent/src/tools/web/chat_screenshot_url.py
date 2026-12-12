"""screenshot_url for the chat: opens a web page in a real browser and attaches a picture of it to the reply.

It needs the run to deliver the file, so it is built for each run and is not in the registry.
The browser service (duckutils-browser) takes the picture. It is saved in the chat attachments
bucket and reported through `on_file`, so the user sees it on the reply.
"""

import re
import uuid
from typing import Callable
from urllib.parse import urlsplit

import httpx
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.clients.browser_client import BrowserClient, BrowserServiceError
from src.core.config import Settings
from src.services.file_content_service import FileContentService

# the bucket of the backend's chat attachments (ConversationAttachmentService.BUCKET)
_CHAT_BUCKET = "chat-attachments"
_FILE_NAME_MAX_CHARACTERS = 40


class ScreenshotUrlInput(BaseModel):
    url: str = Field(
        min_length=8,
        max_length=2000,
        description="Full http(s) URL of the page to capture",
    )
    full_page: bool = Field(
        default=False,
        description="False: the first screen, as a person sees it on opening the page. True: the whole page, cut at a height limit",
    )


class ChatScreenshotUrlTool(BaseTool):
    name: str = "screenshot_url"
    description: str = (
        "Open a web page in a real browser and take a screenshot of it. Use it when the user asks "
        "to see, capture or screenshot a page. The picture is shown to the user with your reply, so "
        "do not write a link to it. To read the text of a page, use fetch_url instead."
    )
    args_schema: type[BaseModel] = ScreenshotUrlInput
    # a page can take a while: longer than the browser service's own limit
    metadata: dict = {"timeout_seconds": 90}
    settings: Settings
    files: FileContentService
    on_file: Callable[[dict], None]  # called with the file made for the user
    transport: httpx.AsyncBaseTransport | None = None

    async def _arun(self, url: str, full_page: bool = False) -> dict | str:
        try:
            content, _ = await BrowserClient(self.settings, self.transport).screenshot(url, full_page=full_page)
        except BrowserServiceError as exc:
            return f"Error: {exc}"

        # no folders in the name: the backend upload refuses "/"
        path = f"{uuid.uuid4()}.png"
        try:
            await self.files.upload(
                content,
                bucket=_CHAT_BUCKET,
                name=path,
                content_type="image/png",
            )
        except Exception as exc:
            return f"The screenshot was taken but could not be saved: {str(exc) or type(exc).__name__}."

        host = re.sub(r"[^a-z0-9]+", "-", (urlsplit(url).hostname or "page").lower()).strip("-")
        self.on_file(
            {
                "file_name": f"screenshot-{host[:_FILE_NAME_MAX_CHARACTERS].strip('-') or 'page'}.png",
                "path": path,
                "content_type": "image/png",
            }
        )
        return {
            "status": "completed",
            "note": "The screenshot is attached to this reply. Do not write a link to it.",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
