"""The tool a model calls to look at a web page when reading its text did not work.

It gives the model a picture of the page, not the user: the model reads what is written on it. A long
page is read one screen at a time, from the top, by asking for the next `offset`.
"""

import base64

import httpx
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.clients.browser_client import BrowserClient, BrowserServiceError
from src.core.config import Settings, get_settings
from src.tools.registry import register

# the height in pixels of one screen the browser service takes
_SCREEN_HEIGHT = 900


class ViewPageInput(BaseModel):
    url: str = Field(
        min_length=8,
        max_length=2000,
        description="Full http(s) URL of the page to look at",
    )
    offset: int = Field(
        default=0,
        ge=0,
        description="Pixels from the top of the page where the screen starts. 0 is the top; the answer says the next offset",
    )


class ViewPageTool(BaseTool):
    name: str = "view_page"
    description: str = (
        "Look at a web page as a picture, one screen at a time, and read what is written on it. Use it "
        "when fetch_url cannot give you the text (the page is blocked for text, its text is drawn as "
        "pictures, or the text you got is empty, cut or garbled). It costs more than fetch_url, so try "
        "fetch_url first. Say in your answer that you read the page from a picture."
    )
    args_schema: type[BaseModel] = ViewPageInput
    # a page can take a while: longer than the browser service's own limit
    metadata: dict = {"timeout_seconds": 90}
    settings: Settings | None = None
    transport: httpx.AsyncBaseTransport | None = None

    async def _arun(self, url: str, offset: int = 0) -> dict | str:
        settings = self.settings or get_settings()

        try:
            content, page_height = await BrowserClient(settings, self.transport).screenshot(url, offset=offset)
        except BrowserServiceError as exc:
            return f"Error: {exc}"

        note = f"This is the screen of the page starting {offset}px from the top."
        if page_height is not None:
            end = offset + _SCREEN_HEIGHT
            note += f" The page is {page_height}px tall."
            if end < page_height:
                note += f" Call view_page again with offset={end} to read further down."
            else:
                note += " This is the end of the page."
        return {
            "status": "completed",
            "note": note,
            "model_images": [
                {
                    "media_type": "image/png",
                    "data": base64.b64encode(content).decode("ascii"),
                }
            ],
        }

    def _run(self, *args, **kwargs) -> str:
        raise NotImplementedError("use ainvoke")


register(ViewPageTool())
