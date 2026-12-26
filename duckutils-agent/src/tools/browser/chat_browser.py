"""The tools that let the chat control a tab of the user's own browser, through the Duck extension.

Each tool sends a `browser_request` event on the run's stream and waits for the frontend to post the
result. They need the run, so they are built for each run and are not in the registry. They are
given to the model only when the caller says the extension is connected.

A tool never raises: a timeout or a refusal comes back as an "Error: ..." string for the model.
"""

import base64
import binascii
import json
import re
import time
import uuid
from collections.abc import Callable
from typing import Literal
from urllib.parse import urlsplit

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.core.logging import get_logger
from src.services.chat.browser_requests import BrowserError, BrowserSession, BrowserStopped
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
_REUSE_KEY_MAX_CHARACTERS = 100

# the page a tool returns with its result
FAST_TEXT_CHARACTERS = 4000
FAST_ELEMENTS = 60
TRUNCATED = "[truncated]"
# the tabs in the prompt
PROMPT_TABS = 25
PROMPT_TITLE_CHARACTERS = 60
PROMPT_URL_CHARACTERS = 100
LOOP_WARNING_AFTER = 3  # identical results in a row: the result gets a warning line
LOOP_STOP_AFTER = 5  # identical results in a row: the result is an error
_FINGERPRINT_CHARACTERS = 300
# the tools whose result is a page: the same call giving the same page again and again is a loop
LOOP_GUARDED_TOOLS = {
    "browser_read",
    "browser_list",
    "browser_open",
    "browser_click",
    "browser_type",
    "browser_scroll",
    "browser_press",
    "browser_navigate",
    "browser_back",
    "browser_find",
}
_RESULT_NOTE = " The result already includes the page and its numbered elements: do not call browser_list or browser_read again right after."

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
WHY_MAX_CHARACTERS = 160
WHY = Field(
    default=None,
    description=(
        "Optional. One short sentence (at most 160 characters, in the user's language) saying what you are trying to "
        "achieve with this step, for example: Send your reply \"IU EM\" to San Tram. It is shown to the user in the "
        "approval dialog: say what and why in plain words, no jargon. Always fill it for a step that sends, posts, "
        "deletes, pays or submits."
    ),
)


class TabInput(BaseModel):
    tab_id: int | None = TAB_ID


class ClickInput(BaseModel):
    index: int = INDEX
    tab_id: int | None = TAB_ID
    why: str | None = WHY


class TypeInput(BaseModel):
    index: int = INDEX
    text: str = Field(max_length=10_000, description="The text to type into the element")
    tab_id: int | None = TAB_ID
    why: str | None = WHY


# the key names the extension presses (KEYS in duckutils-extension/src/lib/actions.ts)
KeyName = Literal[
    "Enter",
    "Escape",
    "Tab",
    "Backspace",
    "Delete",
    "Space",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "PageUp",
    "PageDown",
    "Home",
    "End",
]
MAX_WAIT_SECONDS = 25  # the web app gives up on a request after 30 s
MAX_HOLD_SECONDS = 300


class ScrollInput(BaseModel):
    direction: Literal["up", "down", "top", "bottom"] = Field(
        description="up or down: one screen; top or bottom: the start or the end of the page"
    )
    tab_id: int | None = TAB_ID


class PressInput(BaseModel):
    key: KeyName = Field(description="The key to press on what has the focus now")
    tab_id: int | None = TAB_ID
    why: str | None = WHY


class NavigateInput(BaseModel):
    url: str = Field(
        min_length=8, max_length=2000, description="Full http(s) URL to load in the tab"
    )
    tab_id: int | None = TAB_ID
    why: str | None = WHY


class WaitInput(BaseModel):
    seconds: int | None = Field(
        default=None,
        ge=1,
        le=MAX_WAIT_SECONDS,
        description=f"1 to {MAX_WAIT_SECONDS}; empty = wait until the page has loaded",
    )
    tab_id: int | None = TAB_ID


class FindInput(BaseModel):
    label: str = Field(
        min_length=1, max_length=200, description="Text of the element to look for, as on the page"
    )
    tab_id: int | None = TAB_ID


class AttachInput(BaseModel):
    seconds: int | None = Field(
        default=None,
        ge=1,
        le=MAX_HOLD_SECONDS,
        description=f"1 to {MAX_HOLD_SECONDS}; empty = 30",
    )
    tab_id: int | None = TAB_ID


class GroupInput(BaseModel):
    tab_ids: list[int] | None = Field(
        default=None,
        description="Tab ids from browser_tabs to group; empty = the current tab",
    )
    title: str | None = Field(
        default=None,
        min_length=1,
        max_length=50,
        description="Name of the group; empty = 'DuckAI'",
    )


class UngroupInput(BaseModel):
    tab_ids: list[int] | None = Field(
        default=None,
        description="Tab ids from browser_tabs to take out of their group; empty = the current tab",
    )


class OpenInput(BaseModel):
    url: str = Field(
        min_length=8, max_length=2000, description="Full http(s) URL of the page to open"
    )
    why: str | None = WHY


class NoInput(BaseModel):
    pass


class BrowserTool(BaseTool):
    session: BrowserSession
    action: str = ""
    timeout_seconds: int = READ_TIMEOUT_SECONDS
    acts: bool = False  # a click or typing: the user is brought to the tab the first time in a run

    def __init__(self, **fields):
        super().__init__(**fields)
        self.metadata = {"timeout_seconds": self.timeout_seconds + _LOOP_MARGIN_SECONDS}

    async def _arun(self, **arguments) -> str | dict:
        tab_id = arguments.pop("tab_id", None)

        # what the step is for, shown to the user in the approval dialog (optional, one short sentence)
        why = (arguments.pop("why", None) or "").strip()[:WHY_MAX_CHARACTERS]

        # the model counts from 1, as browser_list shows; on the wire the index is 0-based
        shown_index = arguments.get("index")
        if shown_index is not None:
            if shown_index < 1:
                return (
                    "Error: the number of an element starts at 1. Use a number from browser_list."
                )
            arguments["index"] = shown_index - 1

        # the first act on a tab in this run brings the tab to the front, so the user sees the work
        fronted_tabs = self.session.fronted_tabs
        should_front = self.acts and tab_id not in fronted_tabs
        if should_front:
            arguments["front"] = True

        started = time.monotonic()
        error = ""
        try:
            result = await self.session.call(
                self.action,
                self.timeout_seconds,
                tab_id=tab_id,
                why=why or None,
                **arguments,
            )
            output = await self.describe(
                result, tab_id=tab_id, **{**arguments, "index": shown_index}
            )
            output = self.guard_against_loop(output, tab_id, arguments)

            # a result that describes a failure ("Error: ...") counts as failed
            if isinstance(output, str) and output.startswith("Error:"):
                error = output
            elif should_front:
                fronted_tabs.add(tab_id)
            return output
        except BrowserStopped as exc:
            # the user took over or paused: the message tells the model what to do, it is not an "Error: ..."
            self.session.last_page_call = None
            error = str(exc)
            return error
        except BrowserError as exc:
            self.session.last_page_call = None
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

    async def page_view(self, tab_id: int | None, *, with_text: bool = False) -> str:
        """The page of a tab as the model reads it: title and address, its text when `with_text`,
        and the numbered elements, each cut at a cap. The tool chains these requests after its own,
        so the model needs no round to look at the page.
        """
        try:
            listing = await self.session.call("list", READ_TIMEOUT_SECONDS, tab_id=tab_id)
            page = (
                await self.session.call("read", READ_TIMEOUT_SECONDS, tab_id=tab_id)
                if with_text
                else {}
            )
        except BrowserError:
            return "[The page could not be listed: call browser_list.]"

        lines = []
        tab = listing.get("tab") or {}
        if tab:
            lines.append(f"Page: {tab.get('title') or '(no title)'} — {tab.get('url') or ''}")

        text = (page.get("text") or "").strip()
        if with_text and text:
            if len(text) > FAST_TEXT_CHARACTERS:
                text = f"{text[:FAST_TEXT_CHARACTERS]}\n{TRUNCATED} the page text is longer than {FAST_TEXT_CHARACTERS} characters."
            lines.append(f"Text:\n{text}")

        elements = listing.get("elements") or []
        if not elements:
            lines.append("The page shows no element to click or type into yet.")
        else:
            lines.append(f"Elements (use these numbers with browser_click and browser_type):\n{numbered_elements(elements[:FAST_ELEMENTS])}")
            if len(elements) > FAST_ELEMENTS:
                lines.append(f"{TRUNCATED} {len(elements) - FAST_ELEMENTS} more elements are not shown.")

        return "\n".join(lines)

    def guard_against_loop(self, output, tab_id, arguments: dict):
        """The same call giving the same page again and again: warn the model, then stop it.

        "The same page" is the title, the address and the first characters of the result. Any other
        call in between, or a page that changed, starts the count again.
        """
        session = self.session
        is_page_result = (
            self.name in LOOP_GUARDED_TOOLS
            and isinstance(output, str)
            and not output.startswith("Error:")
        )
        if not is_page_result:
            session.last_page_call = None
            return output

        arguments_key = json.dumps(
            {key: value for key, value in arguments.items() if key != "front"},
            sort_keys=True,
            default=str,
        )
        page_line = re.search(r"^Page: .*$", output, re.MULTILINE)
        page = (page_line.group(0) if page_line else "", output[:_FINGERPRINT_CHARACTERS])
        call = (self.name, tab_id, arguments_key, hash(page))

        if call == session.last_page_call:
            session.same_page_count += 1
        else:
            session.last_page_call = call
            session.same_page_count = 1

        if session.same_page_count >= LOOP_STOP_AFTER:
            return (
                f"Error: you called {self.name} {session.same_page_count} times with the same result. "
                "Stop and tell the user what is blocking you."
            )
        if session.same_page_count >= LOOP_WARNING_AFTER:
            return (
                f"{output}\n\nThis page did not change. Do not repeat the call: wait with "
                "browser_wait, try a different element or approach, or ask the user (ask_user)."
            )
        return output

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")


class BrowserTabsTool(BrowserTool):
    name: str = "browser_tabs"
    description: str = "List the tabs of the user's own browser (id, title, address, active, and the group of the tab). Use it first to find the tab the user means."
    args_schema: type[BaseModel] = NoInput
    action: str = "tabs"

    async def describe(self, result, **arguments) -> str:
        tabs = result.get("tabs") or []
        if not tabs:
            return "No tab is open."

        lines = []
        for tab in tabs:
            # groupId is -1 for a tab that is in no group
            group_id = tab.get("groupId")
            is_grouped = group_id is not None and group_id != -1
            group = f" [group {group_id}: {tab.get('groupTitle') or '(no name)'}]" if is_grouped else ""

            lines.append(
                f"- id {tab.get('id')}{' (active)' if tab.get('active') else ''}{group}: "
                f"{tab.get('title') or '(no title)'} — {tab.get('url') or ''}"
            )

        return "\n".join(lines)


class BrowserScrollTool(BrowserTool):
    name: str = "browser_scroll"
    description: str = "Scroll a tab of the user's own browser: up or down one screen, or to the top or the bottom of the page. You CAN scroll: never tell the user to do it by hand. The result shows the new part of the page: the visible text and the elements." + _RESULT_NOTE
    args_schema: type[BaseModel] = ScrollInput
    action: str = "scroll"
    acts: bool = True

    async def _arun(self, **arguments) -> str:
        # on the wire the direction is the text of the request
        arguments["text"] = arguments.pop("direction")

        return await super()._arun(**arguments)

    async def describe(self, result, tab_id=None, **arguments) -> str:
        said = (result.get("text") or "").strip() or f"Scrolled {arguments.get('text')}."

        return f"{said}\n{await self.page_view(tab_id, with_text=True)}"


class BrowserPressTool(BrowserTool):
    name: str = "browser_press"
    description: str = "Press a key on what has the focus in a tab: Enter, Escape, Tab, Backspace, Delete, Space, an arrow, PageUp, PageDown, Home or End (for example End or PageDown to move down a page, Enter to send a search, Escape to close a dialog). You CAN press keys: never tell the user to do it by hand. The user may approve it. The result shows the page after the key: the visible text and the elements." + _RESULT_NOTE
    args_schema: type[BaseModel] = PressInput
    action: str = "press"
    acts: bool = True

    async def _arun(self, **arguments) -> str:
        arguments["text"] = arguments.pop("key")

        return await super()._arun(**arguments)

    async def describe(self, result, tab_id=None, **arguments) -> str:
        said = (result.get("text") or "").strip() or f"Pressed {arguments.get('text')}."

        return f"{said}\n{await self.page_view(tab_id, with_text=True)}"


class BrowserNavigateTool(BrowserTool):
    name: str = "browser_navigate"
    description: str = "Load another page in a tab that is already open (the tab you work on), without opening a new tab. To open a website for the user use browser_open instead. The user approves it, so it can take a while. You CAN navigate: never tell the user to do it by hand." + _RESULT_NOTE
    args_schema: type[BaseModel] = NavigateInput
    action: str = "navigate"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS
    acts: bool = True

    async def _arun(self, **arguments) -> str:
        parts = urlsplit(arguments["url"])
        is_web_address = parts.scheme in ("http", "https") and bool(parts.netloc)
        if not is_web_address:
            return "Error: only http and https addresses can be loaded."

        return await super()._arun(**arguments)

    async def describe(self, result, url: str = "", tab_id=None, **arguments) -> str:
        tab = result.get("tab") or {}
        tab_id = tab.get("id", tab_id)
        said = f"Loaded {tab.get('title') or '(no title)'} ({tab.get('url') or url})."

        return f"{said}\n{await self.page_view(tab_id)}"


class BrowserBackTool(BrowserTool):
    name: str = "browser_back"
    description: str = "Go back one page in the history of a tab. The user approves it, so it can take a while." + _RESULT_NOTE
    args_schema: type[BaseModel] = TabInput
    action: str = "back"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS
    acts: bool = True

    async def describe(self, result, tab_id=None, **arguments) -> str:
        tab = result.get("tab") or {}
        said = f"Went back to {tab.get('title') or '(no title)'} ({tab.get('url') or ''})."

        return f"{said}\n{await self.page_view(tab.get('id', tab_id))}"


class BrowserWaitTool(BrowserTool):
    name: str = "browser_wait"
    description: str = f"Wait in a tab: for a number of seconds (1 to {MAX_WAIT_SECONDS}), or, with no seconds, until the page has loaded. Use it when a page is still loading or changing. You CAN wait: never tell the user to."
    args_schema: type[BaseModel] = WaitInput
    action: str = "wait"

    async def describe(self, result, **arguments) -> str:
        return (result.get("text") or "").strip() or "Waited."


class BrowserFindTool(BrowserTool):
    name: str = "browser_find"
    description: str = "Look for elements of a tab by their text, best matches first (up to 100). The numbers of the result are the ones browser_click and browser_type take next, in place of the last browser_list. Use it on a long page where browser_list shows too much or not the element you need."
    args_schema: type[BaseModel] = FindInput
    action: str = "find"

    async def _arun(self, **arguments) -> str:
        arguments["text"] = arguments.pop("label")

        return await super()._arun(**arguments)

    async def describe(self, result, **arguments) -> str:
        elements = result.get("elements") or []
        if not elements:
            return f"No element matches '{arguments.get('text')}'."

        shown = numbered_elements(elements[:FAST_ELEMENTS])
        more = len(elements) - FAST_ELEMENTS
        marker = f"\n{TRUNCATED} {more} more elements are not shown." if more > 0 else ""

        return f"Elements that match (use these numbers with browser_click and browser_type):\n{shown}{marker}"


class BrowserAttachTool(BrowserTool):
    name: str = "browser_attach"
    description: str = f"Keep the debugger attached to a tab for a number of seconds (1 to {MAX_HOLD_SECONDS}, 30 if empty), so the browser keeps showing its 'debugging' status while you work on the page. It detaches by itself when the time is over, or with browser_detach."
    args_schema: type[BaseModel] = AttachInput
    action: str = "attach"

    async def describe(self, result, **arguments) -> str:
        return (result.get("text") or "").strip() or "The debugger is attached."


class BrowserDetachTool(BrowserTool):
    name: str = "browser_detach"
    description: str = "Detach the debugger from a tab that browser_attach is holding."
    args_schema: type[BaseModel] = TabInput
    action: str = "detach"

    async def describe(self, result, **arguments) -> str:
        return (result.get("text") or "").strip() or "The debugger is detached."


def skipped_text(result: dict) -> str:
    """The tabs the extension left out, with why: '' when none."""
    skipped = result.get("skipped") or []
    if not skipped:
        return ""

    reasons = ", ".join(f"tab {item.get('tabId')}: {item.get('reason')}" for item in skipped)

    return f" Skipped: {reasons}."


class BrowserGroupTabsTool(BrowserTool):
    name: str = "browser_group_tabs"
    description: str = "Put tabs of the user's own browser into a named group. DuckAI already puts the tabs it works on into a 'DuckAI' group: use this to group other tabs when the user asks. It needs no approval."
    args_schema: type[BaseModel] = GroupInput
    action: str = "group_tabs"

    async def describe(self, result, **arguments) -> str:
        tab_ids = ", ".join(str(tab_id) for tab_id in result.get("tabIds") or [])
        title = result.get("groupTitle") or "(no name)"

        return f"Grouped tabs {tab_ids or '(none)'} in the group '{title}' (group {result.get('groupId')}).{skipped_text(result)}"


class BrowserUngroupTabsTool(BrowserTool):
    name: str = "browser_ungroup_tabs"
    description: str = "Take tabs of the user's own browser out of their group. Use it when the user asks to ungroup tabs, including the 'DuckAI' group. It needs no approval."
    args_schema: type[BaseModel] = UngroupInput
    action: str = "ungroup_tabs"

    async def describe(self, result, **arguments) -> str:
        tab_ids = ", ".join(str(tab_id) for tab_id in result.get("tabIds") or [])

        return f"Ungrouped tabs {tab_ids or '(none)'}.{skipped_text(result)}"


class BrowserReadTool(BrowserTool):
    name: str = "browser_read"
    description: str = "Read the text of a tab of the user's own browser. This is how you learn what is on a page, not a screenshot. It also returns the numbered elements."
    args_schema: type[BaseModel] = TabInput
    action: str = "read"

    async def describe(self, result, tab_id=None, **arguments) -> str:
        text = (result.get("text") or "").strip()
        if len(text) > FAST_TEXT_CHARACTERS:
            text = f"{text[:FAST_TEXT_CHARACTERS]}\n{TRUNCATED} the page text is longer than {FAST_TEXT_CHARACTERS} characters."

        # the text and the elements in one result
        return f"Read the page.\n{text or 'The page has no readable text.'}\n\n{await self.page_view(tab_id)}"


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
    description: str = "Click an element by its number in the last browser_list. The first action on a tab in a run brings that tab to the front for the user. The user approves it, so it can take a while." + _RESULT_NOTE
    args_schema: type[BaseModel] = ClickInput
    action: str = "click"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS
    acts: bool = True

    async def describe(self, result, index: int = 0, tab_id=None, **arguments) -> str:
        said = (result.get("text") or "").strip() or f"Clicked element {index}."

        # what the page looks like after the click comes with the result
        return f"{said}\n{await self.page_view(tab_id)}"


class BrowserTypeTool(BrowserTool):
    name: str = "browser_type"
    description: str = "Type text into an element by its number in the last browser_list. The first action on a tab in a run brings that tab to the front for the user. The user approves it, so it can take a while." + _RESULT_NOTE
    args_schema: type[BaseModel] = TypeInput
    action: str = "type"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS
    acts: bool = True

    async def describe(self, result, index: int = 0, tab_id=None, **arguments) -> str:
        said = (result.get("text") or "").strip() or f"Typed into element {index}."

        # what the page looks like after the typing comes with the result
        return f"{said}\n{await self.page_view(tab_id)}"


class BrowserOpenTool(BrowserTool):
    name: str = "browser_open"
    description: str = "Open a web page in a new tab of the user's own browser; it becomes the current tab. Use this to go to a website or 'open X' (find the URL with web_search first if the user gave none), not clicking through the user's existing tabs. DuckAI works in a 'DuckAI' tab group: opening a URL that a tab of this conversation already has reuses that tab. To continue on the page the user is already on, use the current tab with browser_read, browser_list and browser_click instead of opening it again. For a place inside a site, open the home page and click through, not a guessed deep link. The user approves it, so it can take a while." + _RESULT_NOTE
    args_schema: type[BaseModel] = OpenInput
    action: str = "open"
    timeout_seconds: int = ACT_TIMEOUT_SECONDS

    async def _arun(self, **arguments) -> str:
        parts = urlsplit(arguments["url"])
        is_web_address = parts.scheme in ("http", "https") and bool(parts.netloc)
        if not is_web_address:
            return "Error: only http and https addresses can be opened."

        # the same key and URL again: the extension reuses the tab it opened for this conversation
        conversation_id = self.session.conversation_id
        has_valid_key = bool(conversation_id) and len(conversation_id) <= _REUSE_KEY_MAX_CHARACTERS
        if has_valid_key:
            arguments["reuse_key"] = conversation_id

        return await super()._arun(**arguments)

    async def describe(self, result, url: str = "", **arguments) -> str:
        tab = result.get("tab") or {}
        if not tab:
            return f"Opened {url}."

        # the extension brings an opened tab to the front: the next click needs no second pull
        self.session.fronted_tabs.update({None, tab.get("id")})

        # the title, the text and the elements of the new page come with this result
        opened = f"Opened {tab.get('title') or '(no title)'} ({tab.get('url') or url}) as tab {tab.get('id')}."

        return f"{opened}\n{await self.page_view(tab.get('id'), with_text=True)}"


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


def compact_tabs(tabs: list[dict]) -> str:
    """The tabs for the prompt, one short line each, at most PROMPT_TABS: '' when there are none."""
    lines = []
    for tab in tabs[:PROMPT_TABS]:
        title = (tab.get("title") or "(no title)")[:PROMPT_TITLE_CHARACTERS]
        url = (tab.get("url") or "")[:PROMPT_URL_CHARACTERS]
        active = " (active)" if tab.get("active") else ""
        group = f" [{tab['groupTitle']}]" if tab.get("groupTitle") else ""
        lines.append(f"- id {tab.get('id')}{active}{group}: {title} — {url}")

    if len(tabs) > PROMPT_TABS:
        lines.append(f"{TRUNCATED} {len(tabs) - PROMPT_TABS} more tabs are not shown.")

    return "\n".join(lines)
