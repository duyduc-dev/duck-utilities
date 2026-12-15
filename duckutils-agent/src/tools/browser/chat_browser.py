"""The tools that let the chat control a tab of the user's own browser, through the Duck extension.

Each tool sends a `browser_request` event on the run's stream and waits for the frontend to post the
result. They need the run, so they are built for each run and are not in the registry. They are
given to the model only when the caller says the extension is connected.

A tool never raises: a timeout or a refusal comes back as an "Error: ..." string for the model.
"""

import base64
import binascii
import re
import time
import uuid
from collections.abc import Callable
from urllib.parse import urlsplit

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.core.logging import get_logger
from src.services.chat.browser_requests import BrowserError, BrowserSession
from src.services.file_content_service import FileContentService

logger = get_logger(__name__)

_LOG_TEXT_CHARACTERS = 80
_LOG_ERROR_CHARACTERS = 400

# the bucket of the backend's chat attachments (ConversationAttachmentService.BUCKET)
_CHAT_BUCKET = "chat-attachments"
_DATA_URL = "data:image/png;base64,"
_PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
_MAX_PICTURE_BYTES = 10 * 1024 * 1024
_MAX_TEXT_CHARACTERS = 12_000  # the extension protocol has no offset: the rest is cut
_FILE_NAME_MAX_CHARACTERS = 40

# the user is asked to approve a click or typing in the UI: they get longer than for a read
READ_TIMEOUT_SECONDS = 60
ACT_TIMEOUT_SECONDS = 180
# the tool loop's own limit comes after ours, so our message is what the model reads
_LOOP_MARGIN_SECONDS = 10

TAB_ID = Field(
    default=None,
    description="Tab id from browser_tabs; empty = the current tab",
)
INDEX = Field(description="Number of the element in the last browser_list of this tab")


class TabInput(BaseModel):
    tab_id: int | None = TAB_ID


class ClickInput(BaseModel):
    index: int = INDEX
    tab_id: int | None = TAB_ID


class TypeInput(BaseModel):
    index: int = INDEX
    text: str = Field(max_length=10_000, description="The text to type into the element")
    tab_id: int | None = TAB_ID


class OpenInput(BaseModel):
    url: str = Field(
        min_length=8, max_length=2000, description="Full http(s) URL of the page to open"
    )


class NoInput(BaseModel):
    pass


class BrowserTool(BaseTool):
    session: BrowserSession
    action: str = ""
    timeout_seconds: int = READ_TIMEOUT_SECONDS

    def __init__(self, **fields):
        super().__init__(**fields)
        self.metadata = {"timeout_seconds": self.timeout_seconds + _LOOP_MARGIN_SECONDS}

    async def _arun(self, **arguments) -> str | dict:
        tab_id = arguments.pop("tab_id", None)

        # the model counts from 1, as browser_list shows; on the wire the index is 0-based
        shown_index = arguments.get("index")
        if shown_index is not None:
            if shown_index < 1:
                return (
                    "Error: the number of an element starts at 1. Use a number from browser_list."
                )
            arguments["index"] = shown_index - 1

        started = time.monotonic()
        error = ""
        try:
            result = await self.session.call(
                self.action,
                self.timeout_seconds,
                tab_id=tab_id,
                **arguments,
            )
            output = await self.describe(
                result, tab_id=tab_id, **{**arguments, "index": shown_index}
            )
            # a result that describes a failure ("Error: ...") counts as failed
            if isinstance(output, str) and output.startswith("Error:"):
                error = output
            return output
        except BrowserError as exc:
            error = f"Error: {exc}."
            return error
        finally:
            # never the page text or a picture: only what was asked and how it ended
            text = arguments.get("text")
            logger.debug(
                "browser_call",
                tool=self.name,
                url=arguments.get("url"),
                index=shown_index,
                text=text[:_LOG_TEXT_CHARACTERS] if text else None,
                tab_id=tab_id,
                ok=not error,
                error=error[:_LOG_ERROR_CHARACTERS] or None,
                elapsed_ms=round((time.monotonic() - started) * 1000),
            )

    async def describe(self, result: dict, **arguments) -> str:
        raise NotImplementedError

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")


class BrowserTabsTool(BrowserTool):
    name: str = "browser_tabs"
    description: str = "List the tabs of the user's own browser (id, title, address, active). Use it first to find the tab the user means."
    args_schema: type[BaseModel] = NoInput
    action: str = "tabs"

    async def describe(self, result, **arguments) -> str:
        tabs = result.get("tabs") or []
        if not tabs:
            return "No tab is open."
        return "\n".join(
            f"- id {tab.get('id')}{' (active)' if tab.get('active') else ''}: "
            f"{tab.get('title') or '(no title)'} — {tab.get('url') or ''}"
            for tab in tabs
        )


class BrowserReadTool(BrowserTool):
    name: str = "browser_read"
    description: str = "Read the text of a tab of the user's own browser. This is how you learn what is on a page, with browser_list, not a screenshot."
    args_schema: type[BaseModel] = TabInput
    action: str = "read"

    async def describe(self, result, **arguments) -> str:
        text = (result.get("text") or "").strip()
        if not text:
            return "The page has no readable text."
        if len(text) > _MAX_TEXT_CHARACTERS:
            return f"{text[:_MAX_TEXT_CHARACTERS]}\n[The text is cut: it is longer than {_MAX_TEXT_CHARACTERS} characters.]"
        return text


def numbered_elements(elements: list[dict]) -> str:
    """The elements as the model reads them: 'N. tag: label', counted from 1."""
    return "\n".join(
        f"{number}. {element.get('tag')}: {element.get('label')}"
        for number, element in enumerate(elements, start=1)
    )


class BrowserListTool(BrowserTool):
    name: str = "browser_list"
    description: str = "List the elements of a tab you can click or type into, numbered ('1. button: Search'). Call it before browser_click or browser_type and after the page changes: numbers belong to the last list."
    args_schema: type[BaseModel] = TabInput
    action: str = "list"

    async def describe(self, result, **arguments) -> str:
        elements = result.get("elements") or []
        if not elements:
            return "The page has no element to click or type into."
        return numbered_elements(elements)


class BrowserClickTool(BrowserTool):
    name: str = "browser_click"
    description: str = "Click an element by its number in the last browser_list. The user approves it, so it can take a while."
    args_schema: type[BaseModel] = ClickInput
    action: str = "click"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS

    async def describe(self, result, index: int = 0, **arguments) -> str:
        return (
            result.get("text") or ""
        ).strip() or f"Clicked element {index}. List the page again to see what changed."


class BrowserTypeTool(BrowserTool):
    name: str = "browser_type"
    description: str = "Type text into an element by its number in the last browser_list. The user approves it, so it can take a while."
    args_schema: type[BaseModel] = TypeInput
    action: str = "type"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS

    async def describe(self, result, index: int = 0, **arguments) -> str:
        return (result.get("text") or "").strip() or f"Typed into element {index}."


class BrowserOpenTool(BrowserTool):
    name: str = "browser_open"
    description: str = "Open a web page in a new tab of the user's own browser; it becomes the current tab. For a place inside a site, open the home page and click through, not a guessed deep link. The user approves it, so it can take a while."
    args_schema: type[BaseModel] = OpenInput
    action: str = "open"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS

    async def _arun(self, **arguments) -> str:
        parts = urlsplit(arguments["url"])
        is_web_address = parts.scheme in ("http", "https") and bool(parts.netloc)
        if not is_web_address:
            return "Error: only http and https addresses can be opened."

        return await super()._arun(**arguments)

    async def describe(self, result, url: str = "", **arguments) -> str:
        tab = result.get("tab") or {}
        if not tab:
            return f"Opened {url}."
        opened = f"Opened {tab.get('title') or '(no title)'} ({tab.get('url') or url}) as tab {tab.get('id')}"

        # the model gets the page right away: a model that has to ask for it can stall here
        try:
            listing = await self.session.call("list", READ_TIMEOUT_SECONDS, tab_id=tab.get("id"))
        except BrowserError:
            return f"{opened}. Call browser_list to see the page."

        elements = listing.get("elements") or []
        if not elements:
            return f"{opened}. The page shows no element yet: call browser_read or browser_list again."
        return f"{opened}. Elements of the page (use these numbers with browser_click, no need to call browser_list first):\n{numbered_elements(elements)}"


class BrowserScreenshotTool(BrowserTool):
    name: str = "browser_screenshot"
    description: str = "Screenshot a tab, to SHOW it to the user with your reply (no link needed). To learn what is on the page use browser_read and browser_list: you may not be able to see pictures."
    args_schema: type[BaseModel] = TabInput
    action: str = "screenshot"
    files: FileContentService
    on_file: Callable[[dict], None]  # called with the file made for the user

    async def describe(self, result, **arguments) -> str | dict:
        image = result.get("image") or ""
        if not image.startswith(_DATA_URL):
            return "Error: the browser did not return a picture."
        try:
            content = base64.b64decode(image[len(_DATA_URL) :], validate=True)
        except (binascii.Error, ValueError):
            return "Error: the browser did not return a picture."
        if not content.startswith(_PNG_MAGIC) or len(content) > _MAX_PICTURE_BYTES:
            return "Error: the browser did not return a usable picture."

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

        url = (result.get("tab") or {}).get("url") or ""
        host = re.sub(r"[^a-z0-9]+", "-", (urlsplit(url).hostname or "tab").lower()).strip("-")
        self.on_file(
            {
                "file_name": f"screenshot-{host[:_FILE_NAME_MAX_CHARACTERS].strip('-') or 'tab'}.png",
                "path": path,
                "content_type": "image/png",
            }
        )
        return {
            "status": "completed",
            "note": (
                "The screenshot is attached to this reply: it shows the user the page. Do not write a "
                "link to it. To know what is on the page, use browser_read and browser_list."
            ),
            "model_images": [
                {
                    "media_type": "image/png",
                    "data": image[len(_DATA_URL) :],
                }
            ],
        }
