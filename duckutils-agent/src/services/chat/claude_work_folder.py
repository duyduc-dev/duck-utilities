"""The folder of a Claude agent: the files that tell it who it is, and the files the user attaches.

One folder for each conversation, `<HERDR_WORK_DIR>/<conversation id>`. Claude Code runs in it
headless (see ClaudeHeadlessChatService) and reads these files when it starts:

- `CLAUDE.md`: the persona (the system prompt of the chat) and how the agent answers;
- `.mcp.json`: how it reaches the tools of the chat (claude_mcp_server.py), with the token of the
  conversation;
- `.duck-settings.json`: the settings, with the read guard (docker/duck-read-guard), a PreToolUse
  hook that blocks every read outside the folder, with and without --dangerously-skip-permissions.

The files attached to the new message are saved under `attachments/` and listed in the prompt for
Claude's Read tool. The folders are for the owner only; when Claude runs as another user
(HERDR_RUN_AS) the owner and that user share them by group.
"""

import json
import re
import shlex
import shutil
import sys
import time
import uuid
from pathlib import Path

from src.core.config import Settings
from src.core.logging import get_logger
from src.services.chat.chat_tools import MCP_SERVER_NAME, MCP_TOOL_PREFIX, ActiveRun
from src.services.chat.claude_errors import UNSAFE_REASON, ClaudeFallback
from src.services.chat.claude_prompt import TITLE_MAX_CHARACTERS
from src.services.chat.mcp_token import make_token
from src.services.file_content_service import APP_ROOT, FileContentService

logger = get_logger(__name__)

SETTINGS_FILE = ".duck-settings.json"
# the hook that limits reads to the work folder. In the image (Claude is another user, which cannot
# see the agent's files) it is installed where Claude can run it but not change it
_INSTALLED_READ_GUARD = "/usr/local/bin/duck-read-guard"
_READ_GUARD = APP_ROOT / "docker" / "duck-read-guard"
# "@some/path" in CLAUDE.md imports that file; for one outside the folder Claude Code asks whether to
# allow it. The persona holds text of the user (memory), so every such "@" gets an invisible space
# after it, which makes it plain text. An "@" inside a word (an email address) is left alone
_IMPORT_MARK = re.compile(r"(?<!\w)@")
# the work folders can be read by the owner only; when Claude runs as another user (HERDR_RUN_AS)
# the owner and that user share them through a group
_FOLDER_MODE = 0o700
_FILE_MODE = 0o600
_SHARED_FOLDER_MODE = 0o2770  # setgid: what Claude creates in it stays in the shared group
_SHARED_FILE_MODE = 0o660
_BYTES_PER_MEGABYTE = 1024 * 1024
_BYTES_PER_KILOBYTE = 1024
# the folder of the files attached to a message, and how long it is kept
_ATTACHMENTS_FOLDER = "attachments"
_ATTACHMENT_MAX_AGE_SECONDS = 24 * 60 * 60
_TURN_ID_CHARACTERS = 8
_FILE_NAME_MAX_CHARACTERS = 100
# what Claude's Read tool can read as text, besides images and PDFs
_TEXT_EXTENSIONS = {
    "txt",
    "md",
    "markdown",
    "csv",
    "json",
    "xml",
    "html",
    "css",
    "js",
    "ts",
    "py",
    "java",
    "sql",
    "yaml",
    "yml",
    "log",
}
# what CLAUDE.md adds in the first turn of a conversation. The wording of the title prompt of the
# normal model (prompts/title.py) is for a call that answers with the title only, so it is not
# used as it is; its rule (at most 6 words, the language of the message) is kept
_CLAUDE_MD_TITLE = """
# The title of this conversation

This is the first message of the conversation. End your final message with one last line,
`TITLE: <title>`, where the title names the conversation: at most 6 words (and {max_characters}
characters), with no quotes, no markdown and no dot at the end. Do it in this turn only; the line
is cut off before the user sees your answer.

The title is written in the language the text of the user's message is written in, and nothing
else decides it: not the memory about the user, not the language of the app, not the language of
this file. An English message gets an English title, a Vietnamese message a Vietnamese one. For a
mixed message, use the language of most of its words.

- Message: "How do I read a large CSV file without running out of memory?"
  Last line: `TITLE: Reading large CSV files in Python`
- Message: "Làm sao để đọc file CSV lớn mà không hết bộ nhớ?"
  Last line: `TITLE: Đọc file CSV lớn tiết kiệm bộ nhớ`
"""
# what CLAUDE.md says after the persona: how the agent answers and uses the chat's tools
_CLAUDE_MD_ANSWERING = """
# How you answer here

- Your final message of a turn is the answer the user reads, as markdown. Do not write a file for
  the answer, and do not call a tool only to hand it over.
- The tools of the chat are the tools of the MCP server "{server}" (named mcp__{server}__<tool>).
  They are already allowed: use them whenever the persona above says a tool fits.
- The user's browser is controlled only with the tools mcp__{server}__browser_* (the Duck
  extension), and only when the persona above lists them. When it does not list them, the extension
  is not connected: say so, and do not try another way. Never use any other browser tool, such as
  "Claude in Chrome" (mcp__claude-in-chrome__*), and never ask which browser to use.
  No list of the user's open tabs is given here: call mcp__{server}__browser_tabs once at the start
  of a browser task.
- Files the user attaches are saved in the folder "attachments" next to this file, and the message
  lists them. Read them with your Read tool (it reads images and PDFs too). The user sees only your
  final message, not the files you read.
- When you call mcp__{server}__ask_user, the question is shown to the user and their answer comes in
  the next message. End your turn right after it: do not answer yourself.
"""


class ClaudeWorkFolder:
    """Call from outside: root, save_attachments, write_agent_files, remove_old_attachments."""

    def __init__(self, settings: Settings, files: FileContentService | None = None):
        self._settings = settings
        self._files = files or FileContentService(settings)

    @property
    def is_shared(self) -> bool:
        """Whether Claude runs as another user, which shares the work folders by group."""
        return bool(self._settings.herdr_run_as.strip())

    @property
    def folder_mode(self) -> int:
        return _SHARED_FOLDER_MODE if self.is_shared else _FOLDER_MODE

    @property
    def file_mode(self) -> int:
        return _SHARED_FILE_MODE if self.is_shared else _FILE_MODE

    def root(self) -> Path:
        """The folder of the working folders. Raises ClaudeFallback for one the route must not use.

        It must be an absolute path (after "~") outside the repository and the agent's folder, and
        it must not hold them, so that Claude cannot see or change the code of the developer.
        """
        work_root = Path(self._settings.herdr_work_dir).expanduser()
        if not work_root.is_absolute():
            raise ClaudeFallback(UNSAFE_REASON, "HERDR_WORK_DIR must be an absolute path")

        work_root = work_root.resolve()
        repo_root = next(
            (folder for folder in (APP_ROOT, *APP_ROOT.parents) if (folder / ".git").exists()),
            APP_ROOT,
        )
        if work_root.is_relative_to(repo_root) or repo_root.is_relative_to(work_root):
            raise ClaudeFallback(
                UNSAFE_REASON, f"HERDR_WORK_DIR {work_root} is in or around the repo"
            )

        return work_root

    async def save_attachments(self, work_dir: Path, attachments: list[dict]) -> str:
        """Save the files of the message under `attachments/<turn id>/`; the lines that list them.

        Returns "" for a message with no file. Raises ClaudeFallback when the files are over the
        size limit or cannot be downloaded: the folder of this message is removed again.
        """
        if not attachments:
            return ""

        turn_dir = work_dir / _ATTACHMENTS_FOLDER / uuid.uuid4().hex[:_TURN_ID_CHARACTERS]
        turn_dir.mkdir(mode=self.folder_mode, parents=True)
        turn_dir.chmod(self.folder_mode)
        max_megabytes = self._settings.herdr_max_attachment_megabytes
        limit = max_megabytes * _BYTES_PER_MEGABYTE
        total = 0
        lines = []
        try:
            for attachment in attachments:
                # the same download as for the normal model
                data = await self._files.read_bytes(
                    attachment["path"],
                    bucket=attachment["bucket"],
                )
                total += len(data)
                if total > limit:
                    raise ClaudeFallback(f"the files are larger than {max_megabytes} MB")

                path = self._free_path(turn_dir, attachment["file_name"])
                path.write_bytes(data)
                path.chmod(self.file_mode)
                description = self._describe(attachment, path, len(data))
                lines.append(f"- {path.relative_to(work_dir)} ({description})\n")
        except ClaudeFallback:
            shutil.rmtree(turn_dir, ignore_errors=True)
            raise
        except Exception as error:
            shutil.rmtree(turn_dir, ignore_errors=True)
            raise ClaudeFallback("the files could not be downloaded", str(error)) from error

        return (
            "The user attached these files (read them with your Read tool):\n"
            + "".join(lines)
            + "\n"
        )

    @staticmethod
    def _free_path(turn_dir: Path, file_name: str) -> Path:
        """A path in `turn_dir` for the file: its base name, with odd characters replaced."""
        base_name = Path(file_name.replace("\\", "/")).name
        stem, dot, extension = base_name.rpartition(".")
        if not dot:
            stem, extension = base_name, ""

        # letters (of any language), digits, "_", "-" and "." only: no spaces or shell characters
        stem = re.sub(r"[^\w-]", "_", stem).strip("_.")[:_FILE_NAME_MAX_CHARACTERS] or "file"
        extension = re.sub(r"[^A-Za-z0-9]", "", extension)[:10]
        suffix = f".{extension}" if extension else ""

        path = turn_dir / f"{stem}{suffix}"
        number = 2
        while path.exists():
            path = turn_dir / f"{stem}-{number}{suffix}"
            number += 1

        return path

    @staticmethod
    def _describe(attachment: dict, path: Path, size: int) -> str:
        """What the file is, for the list: Claude reads images, PDFs and text, not binaries."""
        extension = path.suffix.lstrip(".").lower()
        if attachment.get("kind") == "image":
            kind = "image"
        elif extension == "pdf":
            kind = "PDF"
        elif extension in _TEXT_EXTENSIONS:
            kind = "text"
        else:
            kind = "binary file, you cannot read it directly"

        return f"{kind}, {max(size // _BYTES_PER_KILOBYTE, 1)} KB"

    def write_agent_files(
        self,
        conversation_id: str,
        work_dir: Path,
        run: ActiveRun,
        asks_title: bool = False,
    ) -> Path:
        """Write `.mcp.json` (how Claude reaches the tools), `CLAUDE.md` (who it is) and the
        settings with the read guard.

        Returns the path of `.mcp.json`.

        Claude Code also loads the CLAUDE.md of the user's own folder (~/.claude/CLAUDE.md) on a
        developer machine; in the Docker container there is none. Both files are for the owner only:
        the first holds the token of the conversation.
        Claude cannot change any of them: it has no tool that writes.
        """
        secret = self._settings.herdr_mcp_secret
        if not secret:
            raise ClaudeFallback(UNSAFE_REASON, "HERDR_MCP_SECRET is empty")

        mcp_config = work_dir / ".mcp.json"
        config = {
            "mcpServers": {
                MCP_SERVER_NAME: {
                    "type": "http",
                    "url": self._settings.herdr_mcp_url,
                    "headers": {"Authorization": f"Bearer {make_token(secret, conversation_id)}"},
                },
            },
        }
        persona = run.system_prompt + _CLAUDE_MD_ANSWERING.format(server=MCP_SERVER_NAME)
        if asks_title:
            persona += _CLAUDE_MD_TITLE.format(max_characters=TITLE_MAX_CHARACTERS)
        persona = _IMPORT_MARK.sub("@\u200b", persona)
        # the guard runs before every tool call. "|| exit 2": Claude Code blocks the call only for
        # exit code 2, so a guard that cannot run must give it too
        guard = [_INSTALLED_READ_GUARD]
        if not self.is_shared:
            guard = [sys.executable, "-I", str(_READ_GUARD)]
        guard_command = f"{shlex.join([*guard, str(work_dir), MCP_TOOL_PREFIX])} || exit 2"
        settings = {
            "disableAllHooks": False,
            "hooks": {
                "PreToolUse": [
                    {
                        "matcher": "*",
                        "hooks": [
                            {
                                "type": "command",
                                "command": guard_command,
                            },
                        ],
                    },
                ],
            },
        }

        for path, content in (
            (work_dir / SETTINGS_FILE, json.dumps(settings, indent=2)),
            (mcp_config, json.dumps(config, indent=2)),
            (work_dir / "CLAUDE.md", persona),
        ):
            path.write_text(content, encoding="utf-8")
            path.chmod(self.file_mode)

        return mcp_config

    def remove_old_attachments(self) -> None:
        """Remove the folders of attached files older than a day, in the work folders only."""
        try:
            work_root = self.root()
        except ClaudeFallback:
            return

        limit = time.time() - _ATTACHMENT_MAX_AGE_SECONDS
        for turn_dir in work_root.glob(f"*/{_ATTACHMENTS_FOLDER}/*"):
            if turn_dir.is_dir() and not turn_dir.is_symlink() and turn_dir.stat().st_mtime < limit:
                shutil.rmtree(turn_dir, ignore_errors=True)
