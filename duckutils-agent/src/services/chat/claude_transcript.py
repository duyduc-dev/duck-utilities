"""What a Claude agent said and used in a turn, read from the transcript Claude Code writes.

Claude Code appends each session to `<claude home>/projects/<work folder, with every character that
is not a letter or digit replaced by "-">/<session id>.jsonl`. An assistant line has
`message.id`, `message.content` (a block of text, thinking or a tool call: one block for each line)
and `message.usage`. One message is on several lines, so a message is counted once by its id, with
the last line's usage. A conversation can have several files: Claude is started again when the
model changes, and each start is a new session. `claude --resume <session id>` (the name of the file)
goes on in the same file: it is appended to, the history is not copied (checked with the real
Claude Code, also with another model).

The lines can arrive a moment after herdr says the agent is done, so a turn can be read half
written: a message with a tool call (`stop_reason` "tool_use") is never taken for the answer.
"""

import json
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from src.core.logging import get_logger

logger = get_logger(__name__)

# the script of the Docker image that reads a transcript as the user of Claude
# (docker/duck-transcript)
_READER = "/usr/local/bin/duck-transcript"
_READER_TIMEOUT_SECONDS = 10

# the name of a transcript file: the session id, which is typed into a shell to resume it
_SESSION_FILE = re.compile(r"^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$")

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
    text: str  # the answer: the text of the last message. "" when it has none (yet)


class ClaudeTranscript:
    """The transcripts of one conversation. Call `mark` before a turn and `read_since` after it."""

    def __init__(self, claude_home: str, work_dir: Path, run_as: str = ""):
        """`run_as`: the user Claude runs as, when it is not this process's: its files (mode 0600)
        are then listed and read by the helper script, run as that user through sudo.
        """
        home = Path(claude_home or os.environ.get("CLAUDE_CONFIG_DIR") or "~/.claude").expanduser()
        self._directory = home / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(work_dir))
        self._work_dir = str(work_dir)
        self._run_as = run_as.strip()

    def mark(self) -> dict[str, int]:
        """The size of each transcript now, in bytes: where the next turn starts."""
        return {name: size for name, (size, _) in self._list().items()}

    def session_id(self) -> str | None:
        """The newest session of this work folder that has an answer, to resume it. Or None.

        `claude --resume` also opens the session of another folder, so only a transcript that says
        it was made in this folder is taken (two folder names can give the same projects folder).
        One with no answer yet cannot be resumed.
        """
        newest_first = sorted(self._list().items(), key=lambda item: item[1][1], reverse=True)
        for name, _ in newest_first:
            match = _SESSION_FILE.match(name)
            if match is None:
                continue

            entries = (self._assistant_entry(line) for line in self._new_lines(name, 0))
            if any(entry and entry.get("cwd") == self._work_dir for entry in entries):
                return match.group(1)

        return None

    def read_since(self, marks: dict[str, int]) -> ClaudeTurn:
        """The usage and the answer of the lines written after `marks`.

        A line that is not valid JSON is skipped. A transcript that is new since `marks` is read
        from its start. A subagent's lines (`isSidechain`) count for the usage, not for the answer.
        """
        usages: dict[str, dict] = {}
        texts: dict[str, list[str]] = {}  # the answer's messages, in the order they appeared
        tool_messages: set[str] = set()  # the messages that call a tool: not the answer
        # the newest session last: its messages are the latest
        files = sorted(self._list().items(), key=lambda item: (item[1][1], item[0]))
        for name, _ in files:
            for line in self._new_lines(name, marks.get(name, 0)):
                entry = self._assistant_entry(line)
                if entry is None:
                    continue

                message = entry["message"]
                if isinstance(message.get("usage"), dict):
                    # the last line of a message has its final counts
                    usages[message["id"]] = message["usage"]
                if not entry.get("isSidechain"):
                    texts.setdefault(message["id"], []).extend(self._text_blocks(message))
                    if message.get("stop_reason") == "tool_use":
                        tool_messages.add(message["id"])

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
        last_id = list(texts)[-1] if texts else None
        is_answer = last_id is not None and last_id not in tool_messages
        last_message = texts[last_id] if is_answer else []

        return ClaudeTurn(usage=usage, text="\n\n".join(last_message).strip())

    def _list(self) -> dict[str, tuple[int, int]]:
        """File name -> (size, modified time in ns) of each transcript of the conversation."""
        if self._run_as:
            output = self._run_reader(["list", str(self._directory)])
            try:
                return {name: (info[0], info[1]) for name, info in json.loads(output).items()}
            except (ValueError, TypeError, IndexError, AttributeError):
                return {}

        if not self._directory.is_dir():
            return {}

        files = {}
        for path in self._directory.glob("*.jsonl"):
            info = path.stat()
            files[path.name] = (info.st_size, info.st_mtime_ns)

        return files

    def _new_lines(self, name: str, offset: int) -> list[bytes]:
        if self._run_as:
            return self._run_reader(["read", str(self._directory), name, str(offset)]).splitlines()

        try:
            with (self._directory / name).open("rb") as transcript:
                transcript.seek(offset)
                return transcript.read().splitlines()
        except OSError as error:
            logger.warning("claude_transcript_unreadable", error=type(error).__name__)
            return []

    def _run_reader(self, args: list[str]) -> bytes:
        """The output of the helper script as the Claude user; empty when it fails.

        It blocks for a few milliseconds: the script only lists or reads a file.
        """
        command = ["sudo", "-n", "-u", self._run_as, "-H", _READER, *args]
        try:
            result = subprocess.run(
                command,
                capture_output=True,
                check=False,
                timeout=_READER_TIMEOUT_SECONDS,
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            logger.warning("claude_transcript_unreadable", error=type(error).__name__)
            return b""

        if result.returncode != 0:
            logger.warning(
                "claude_transcript_unreadable", error=result.stderr[:200].decode(errors="replace")
            )
            return b""

        return result.stdout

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
