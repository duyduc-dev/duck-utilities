"""What a Claude agent said and used in a turn, read from the transcript Claude Code writes.

Claude Code appends each session to `<claude home>/projects/<work folder, with every character that
is not a letter or digit replaced by "-">/<session id>.jsonl`. An assistant line has
`message.id`, `message.content` (a block of text, thinking or a tool call: one block for each line)
and `message.usage`. One message is on several lines, so a message is counted once by its id, with
the last line's usage. A conversation can have several files: Claude is started again when the
model changes, and each start is a new session.
"""

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path

from src.core.logging import get_logger

logger = get_logger(__name__)

# the keys of `usage` that are input: the new text and what the cache wrote and read. The normal
# model's count (free_claude_code.py) adds the same three
_INPUT_KEYS = ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")


@dataclass(frozen=True)
class ClaudeUsage:
    input_tokens: int
    output_tokens: int
    messages: int  # how many different messages were counted


@dataclass(frozen=True)
class ClaudeTurn:
    usage: ClaudeUsage | None  # None: no message with a usage was found
    text: str  # the text of the last message of the turn: the answer. "" when it has none


class ClaudeTranscript:
    """The transcripts of one conversation. Call `mark` before a turn and `read_since` after it."""

    def __init__(self, claude_home: str, work_dir: Path):
        home = Path(claude_home or os.environ.get("CLAUDE_CONFIG_DIR") or "~/.claude").expanduser()
        self._directory = home / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(work_dir))

    def mark(self) -> dict[str, int]:
        """The size of each transcript now, in bytes: where the next turn starts."""
        if not self._directory.is_dir():
            return {}

        return {path.name: path.stat().st_size for path in self._directory.glob("*.jsonl")}

    def read_since(self, marks: dict[str, int]) -> ClaudeTurn:
        """The usage and the answer of the lines written after `marks`.

        A line that is not valid JSON is skipped. A transcript that is new since `marks` is read
        from its start. A subagent's lines (`isSidechain`) count for the usage, not for the answer.
        """
        usages: dict[str, dict] = {}
        texts: dict[str, list[str]] = {}  # the answer's messages, in the order they appeared
        if self._directory.is_dir():
            # the newest session last: its messages are the latest
            files = sorted(
                self._directory.glob("*.jsonl"),
                key=lambda path: (path.stat().st_mtime_ns, path.name),
            )
            for path in files:
                for line in self._new_lines(path, marks.get(path.name, 0)):
                    entry = self._assistant_entry(line)
                    if entry is None:
                        continue

                    message = entry["message"]
                    if isinstance(message.get("usage"), dict):
                        # the last line of a message has its final counts
                        usages[message["id"]] = message["usage"]
                    if not entry.get("isSidechain"):
                        texts.setdefault(message["id"], []).extend(self._text_blocks(message))

        usage = None
        if usages:
            usage = ClaudeUsage(
                input_tokens=sum(
                    counts.get(key) or 0 for counts in usages.values() for key in _INPUT_KEYS
                ),
                output_tokens=sum(counts.get("output_tokens") or 0 for counts in usages.values()),
                messages=len(usages),
            )

        # the answer is the text of the last message: what Claude said before its tools is not
        last_message = list(texts.values())[-1] if texts else []

        return ClaudeTurn(usage=usage, text="\n\n".join(last_message).strip())

    @staticmethod
    def _new_lines(path: Path, offset: int) -> list[bytes]:
        try:
            with path.open("rb") as transcript:
                transcript.seek(offset)
                return transcript.read().splitlines()
        except OSError as error:
            logger.warning("claude_transcript_unreadable", error=type(error).__name__)
            return []

    @staticmethod
    def _assistant_entry(line: bytes) -> dict | None:
        try:
            entry = json.loads(line)
        except ValueError:
            return None

        if not isinstance(entry, dict) or entry.get("type") != "assistant":
            return None

        message = entry.get("message")
        is_message = isinstance(message, dict) and bool(message.get("id"))

        return entry if is_message else None

    @staticmethod
    def _text_blocks(message: dict) -> list[str]:
        content = message.get("content")
        if isinstance(content, str):
            return [content]

        return [
            block["text"]
            for block in content or []
            if isinstance(block, dict)
            and block.get("type") == "text"
            and isinstance(block.get("text"), str)
        ]
