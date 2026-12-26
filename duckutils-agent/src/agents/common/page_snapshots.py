"""Old page snapshots leave the history the model is sent again in every round."""

import re

from langchain_core.messages import AIMessage, BaseMessage, ToolMessage

from src.core.logging import get_logger

logger = get_logger(__name__)

# the tools whose result is a snapshot of a page
SNAPSHOT_TOOLS = {
    "browser_read",
    "browser_open",
    "browser_click",
    "browser_type",
    "browser_scroll",
    "browser_press",
    "browser_navigate",
    "browser_back",
    "browser_find",
    "browser_list",
}
PRUNED_MARKER = "[older page snapshot removed; the latest result of this tab is below]"
_NUMBERED_ELEMENT = re.compile(r"^\d+\. ")
_OPENED_TAB = re.compile(r"as tab (\d+)")


def prune_page_snapshots(messages: list[BaseMessage]) -> int:
    """Replace the page part of every snapshot that a newer one of the same tab has made old.

    The first line (what the action did) and the `Page:` line (title, address) stay. Only the
    content of a tool message changes, so each tool call keeps its result. Returns the number of
    characters saved. `messages` is changed in place; the message objects are copies.
    """
    # the arguments of each tool call, to know the tab a result belongs to
    arguments_by_call_id = {
        call["id"]: call["args"]
        for message in messages
        if isinstance(message, AIMessage)
        for call in message.tool_calls
    }

    saved = 0
    tabs_with_latest_snapshot = set()

    # from the newest: the first snapshot met of a tab is its latest, and stays whole
    for position in range(len(messages) - 1, -1, -1):
        message = messages[position]
        is_snapshot = (
            isinstance(message, ToolMessage)
            and message.name in SNAPSHOT_TOOLS
            and isinstance(message.content, str)
            and not message.content.startswith("Error:")
        )
        if not is_snapshot:
            continue

        # the tab of the call; a new tab has no id in its arguments, but the result names it
        tab = (arguments_by_call_id.get(message.tool_call_id) or {}).get("tab_id")
        if tab is None:
            opened = _OPENED_TAB.search(message.content.split("\n", 1)[0])
            tab = int(opened.group(1)) if opened else None

        if tab not in tabs_with_latest_snapshot:
            tabs_with_latest_snapshot.add(tab)
            continue

        lines = message.content.split("\n")
        if message.content.endswith(PRUNED_MARKER):
            continue

        # a list result is only elements: no first line to keep
        kept = [] if _NUMBERED_ELEMENT.match(lines[0]) else [lines[0]]
        kept += [line for line in lines[1:] if line.startswith("Page: ")]
        pruned = "\n".join([*kept, PRUNED_MARKER])
        if len(pruned) >= len(message.content):
            continue

        saved += len(message.content) - len(pruned)
        messages[position] = message.model_copy(update={"content": pruned})

    if saved:
        logger.debug(
            "page_snapshots_pruned",
            characters_saved=saved,
            tokens_saved_estimate=saved // 4,
        )

    return saved
