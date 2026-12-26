"""The events of a headless Claude Code (`--output-format stream-json`) as events of the chat.

One JSON object is one line. The ones used here (checked with Claude Code 2.1.358):

- `system` / `init`: `session_id`.
- `stream_event` (with `--include-partial-messages`): `event` is a message of the API in pieces.
  `message_start` (`message.usage`), `content_block_start` (`content_block.type`: text, thinking,
  tool_use), `content_block_delta` (`delta`: text_delta `text`, thinking_delta `thinking`),
  `message_delta` (`usage.output_tokens`).
- `assistant`: a whole message, with its `content` blocks (text, tool_use with `id`, `name`, `input`).
- `user`: the results of tools, as `tool_result` blocks (`tool_use_id`, `content`, `is_error`).
- `result`: the end of the turn: `subtype`, `is_error`, `result` (the text), `usage`.
"""

from collections.abc import Callable
from dataclasses import dataclass

from src.core.events import EventType
from src.services.chat.chat_tools import MCP_TOOL_PREFIX
from src.services.chat.claude_prompt import split_title

# the longest part of a tool result that is put in the event
_RESULT_PREVIEW = 500
# between two messages of text, as two paragraphs
_PARAGRAPH = "\n\n"
_TITLE_WORD = "title:"
_INPUT_KEYS = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")


@dataclass(frozen=True)
class StreamUsage:
    input_tokens: int  # the new text and what the cache wrote and read, as the normal model counts
    output_tokens: int
    cache_creation_input_tokens: int
    cache_read_input_tokens: int


def usage_of(usage: dict) -> StreamUsage:
    """The usage of a `result` event or of a message of the API."""
    return StreamUsage(
        input_tokens=sum(usage.get(key) or 0 for key in _INPUT_KEYS),
        output_tokens=usage.get("output_tokens") or 0,
        cache_creation_input_tokens=usage.get("cache_creation_input_tokens") or 0,
        cache_read_input_tokens=usage.get("cache_read_input_tokens") or 0,
    )


class TitleHold:
    """Keeps back the end of the text that may be the `TITLE:` last line, so it is never shown.

    Call `feed` with each piece (it returns what may be shown now) and `finish` at the end (the
    rest of the text, and the title).
    """

    def __init__(self):
        self._pending = ""

    def feed(self, piece: str) -> str:
        self._pending += piece

        # the whitespace at the end waits too: it is not part of the answer when a title follows
        body = self._pending.rstrip()
        last_line_start = body.rfind("\n") + 1
        last_line = body[last_line_start:].strip().lower()
        may_be_title = bool(last_line) and (
            last_line.startswith(_TITLE_WORD) or _TITLE_WORD.startswith(last_line)
        )

        shown_until = len(body)
        if may_be_title:
            shown_until = len(self._pending[:last_line_start].rstrip())

        shown, self._pending = self._pending[:shown_until], self._pending[shown_until:]

        return shown

    def finish(self) -> tuple[str, str]:
        """(the text that was kept back and is part of the answer, the title or "")."""
        pending, self._pending = self._pending, ""
        text, title = split_title(pending)

        # a title line alone is all of `pending`: split_title leaves "" and the title
        return (text if title else pending.rstrip()), title


class ClaudeStreamMapper:
    """Call `handle` with each parsed line. Streams the text, the thinking and the tools as events.

    The tools of the chat (the MCP server `duck`) send their own events from the MCP server, so
    only the other tools of Claude (Read) are reported from the stream. The text is what was
    shown to the user, without the title line.
    """

    def __init__(
        self,
        emit: Callable[..., None],
        step_id: str,
        *,
        wants_title: bool = False,
    ):
        self._emit = emit
        self._step_id = step_id
        self._hold = TitleHold() if wants_title else None

        self.session_id: str | None = None
        self.text = ""
        self.title = ""
        self.result: dict | None = None

        # what Claude has said so far in the messages of this turn, for a turn that has no result
        self._message_usage: list[dict] = []
        self._block_is_text = False
        self._block_is_new = False
        self._streamed_in_message = False
        self._outside_tools: dict[str, str] = {}

    @property
    def usage(self) -> StreamUsage | None:
        """The usage of the turn: the result's, or the sum of the messages seen so far."""
        if self.result is not None and self.result.get("usage"):
            return usage_of(self.result["usage"])

        if not self._message_usage:
            return None

        totals = [usage_of(usage) for usage in self._message_usage]
        return StreamUsage(
            input_tokens=sum(total.input_tokens for total in totals),
            output_tokens=sum(total.output_tokens for total in totals),
            cache_creation_input_tokens=sum(total.cache_creation_input_tokens for total in totals),
            cache_read_input_tokens=sum(total.cache_read_input_tokens for total in totals),
        )

    def handle(self, event: dict) -> None:
        kind = event.get("type")
        if kind == "system" and event.get("subtype") == "init":
            self.session_id = event.get("session_id") or self.session_id
        elif kind == "stream_event":
            self._handle_stream_event(event.get("event") or {})
        elif kind == "assistant":
            self._handle_message(event.get("message") or {})
        elif kind == "user":
            self._handle_tool_results(event.get("message") or {})
        elif kind == "result":
            self.result = event
            self.session_id = event.get("session_id") or self.session_id

    def finish(self) -> None:
        """The end of the turn: the text kept back for the title is settled."""
        if self._hold is None:
            return

        rest, self.title = self._hold.finish()
        if rest:
            self._show(rest)

    def _handle_stream_event(self, event: dict) -> None:
        kind = event.get("type")
        if kind == "message_start":
            self._streamed_in_message = False
            self._message_usage.append(dict((event.get("message") or {}).get("usage") or {}))
        elif kind == "message_delta" and self._message_usage:
            self._message_usage[-1]["output_tokens"] = (event.get("usage") or {}).get(
                "output_tokens", 0
            )
        elif kind == "content_block_start":
            self._block_is_text = (event.get("content_block") or {}).get("type") == "text"
            self._block_is_new = True
        elif kind == "content_block_delta":
            delta = event.get("delta") or {}
            if delta.get("type") == "text_delta":
                self._text_piece(delta.get("text") or "")
            elif delta.get("type") == "thinking_delta" and delta.get("thinking"):
                self._emit(EventType.THINKING, step_id=self._step_id, text=delta["thinking"])

    def _handle_message(self, message: dict) -> None:
        """A whole message: the tools it calls, and the text when no piece of it was streamed."""
        for block in message.get("content") or []:
            if block.get("type") == "text" and not self._streamed_in_message:
                # no partial messages came (an older Claude Code): the whole text is the piece
                self._block_is_new = True
                self._text_piece(block.get("text") or "")
            elif block.get("type") == "tool_use":
                name = block.get("name") or ""
                if name.startswith(MCP_TOOL_PREFIX):
                    continue

                self._outside_tools[block.get("id") or ""] = name
                self._emit(
                    EventType.TOOL_CALL,
                    step_id=self._step_id,
                    tool=name,
                    args=block.get("input") or {},
                )

    def _handle_tool_results(self, message: dict) -> None:
        content = message.get("content")
        if not isinstance(content, list):
            return

        for block in content:
            name = self._outside_tools.pop(block.get("tool_use_id") or "", None)
            if block.get("type") != "tool_result" or name is None:
                continue

            result = block.get("content")
            if isinstance(result, list):
                result = " ".join(part.get("text", "") for part in result if isinstance(part, dict))

            self._emit(
                EventType.TOOL_RESULT,
                step_id=self._step_id,
                tool=name,
                ok=not block.get("is_error"),
                result=str(result or "")[:_RESULT_PREVIEW],
            )

    def _text_piece(self, piece: str) -> None:
        if not piece:
            return

        self._streamed_in_message = True

        # the text of a new message is another paragraph, not glued to the one before
        if self._block_is_new and self.text and not self.text.endswith(_PARAGRAPH):
            piece = _PARAGRAPH + piece
        self._block_is_new = False

        if self._hold is None:
            self._show(piece)
            return

        shown = self._hold.feed(piece)
        if shown:
            self._show(shown)

    def _show(self, text: str) -> None:
        self.text += text
        self._emit(EventType.TOKEN, step_id=self._step_id, text=text)
