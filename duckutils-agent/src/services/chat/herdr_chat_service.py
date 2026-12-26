"""Answers a chat message with a Claude agent that runs in a Herdr tab.

One agent for each conversation, named `duck-chat-<8 characters of the conversation id>`, working in
its own folder. Claude keeps its context between the messages because its session stays open, and
an agent that was closed goes on with the same session (`claude --resume`). The agents are few, so a
message closes the finished agents of the same user's other conversations, and, when all places are
taken, the finished agent that has waited longest. The
answer is the text of Claude's last message, read from the transcript Claude Code writes. The screen
is never the answer: it shows our prompt and paths.

The agent has the tools of the chat through an MCP server (herdr_mcp_server.py): while a message is
being answered, its run is registered here, and a tool call of the agent is served for that run.

Safety: the user writes what Claude is told, so Claude Code itself limits it to its work folder. A
PreToolUse hook (docker/duck-read-guard) blocks every read outside it, with and without
--dangerously-skip-permissions, and the `@file` mentions (which read a file with no tool call) are
switched off. Nothing the user types is ever put into a question Claude Code shows.

The files attached to the new message are saved in the work folder, and the message lists them for
Claude's Read tool. Not in this version: the files of earlier messages, token streaming.
"""

import asyncio
import contextlib
import json
import re
import shlex
import shutil
import sys
import time
import uuid
from collections.abc import Callable
from pathlib import Path

from src.clients.herdr_client import AGENT_NAME_PREFIX, HerdrClient, HerdrError, HerdrState
from src.core.config import Settings
from src.core.events import EventType
from src.core.logging import get_logger
from src.llm.usage import record_usage
from src.services.chat.chat_tools import MCP_SERVER_NAME, MCP_TOOL_PREFIX, ActiveRun
from src.services.chat.claude_transcript import ClaudeTranscript
from src.services.chat.mcp_token import make_token
from src.services.file_content_service import APP_ROOT, FileContentService

logger = get_logger(__name__)

_NAME_ID_CHARACTERS = 8
_TOOL_NAME = "claude_agent"
# Options and environment for the Claude of a chat agent only (not the developer's own Claude)
# that cut the tokens of a turn. Measured on a real agent (haiku, MCP bridge, 2 turns: a greeting,
# then a question that calls the calculator), model calls and tokens read from the cache or written:
#   Claude's default:             turn 1: 1 call, 43k    turn 2: 3 calls, 133k  (ToolSearch first)
#   ENABLE_TOOL_SEARCH=false:     turn 1: 1 call, 79k    turn 2: 2 calls, 159k  (all tools loaded)
#   + --tools Read:               turn 1: 1 call, 19k    turn 2: 2 calls, 39k
#   + the lean options below:     turn 1: 1 call, 18k    turn 2: 2 calls, 37k   <- used
#   + --setting-sources project,local: the same (18k, 37k), so it is left out
# --tools Read: the agent needs no shell or editor (the tools of the chat come from the MCP server)
# ENABLE_TOOL_SEARCH=false: the MCP tools are in the context from the start: no ToolSearch call
# --no-chrome: no "Claude in Chrome" tools, the browser is the user's, through the Duck extension
_CLAUDE_FLAGS = [
    "--tools",
    "Read",
    "--no-chrome",
    "--disable-slash-commands",
    "--exclude-dynamic-system-prompt-sections",
]
_CLAUDE_ENV = {
    "ENABLE_TOOL_SEARCH": "false",
    # an old, long session that is resumed must not ask "Resume from summary?": nobody can answer
    "CLAUDE_CODE_RESUME_THRESHOLD_MINUTES": "1000000000",
    "CLAUDE_CODE_RESUME_TOKEN_THRESHOLD": "1000000000",
    "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
    "CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS": "1",
    # "@/some/path" in a message would put that file in the context without any tool call, so the
    # read guard would not see it: both switches turn that off
    "CLAUDE_CODE_DISABLE_ATTACHMENTS": "1",
    "CLAUDE_CODE_DISABLE_FILE_MENTIONS": "1",
}
# the hook that limits reads to the work folder. In the image (Claude is another user, which cannot
# see the agent's files) it is installed where Claude can run it but not change it
_INSTALLED_READ_GUARD = "/usr/local/bin/duck-read-guard"
_READ_GUARD = APP_ROOT / "docker" / "duck-read-guard"
_SETTINGS_FILE = ".duck-settings.json"
_BLOCKED_SCREEN_LINES = 25
_BLOCKED_LINE_CHARACTERS = 200
# "@some/path" in CLAUDE.md imports that file; for one outside the folder Claude Code asks whether to
# allow it. The persona holds text of the user (memory), so every such "@" gets an invisible space
# after it, which makes it plain text. An "@" inside a word (an email address) is left alone
_IMPORT_MARK = re.compile(r"(?<!\w)@")
_SECONDS_PER_MINUTE = 60
# Claude can write the end of its transcript a moment after herdr says it is done: how many times
# the answer is looked for again, and the pause between
_REPLY_RETRIES = 20
_REPLY_RETRY_SECONDS = 0.25
# the longest part of the reply that is put in the tool result event
_RESULT_MAX_CHARACTERS = 500
# how long the answer of the health check is kept
_AVAILABLE_CACHE_SECONDS = 30
# the work folders can be read by the owner only; when Claude runs as another user (HERDR_RUN_AS)
# the owner and that user share them through a group
_FOLDER_MODE = 0o700
_FILE_MODE = 0o600
_SHARED_FOLDER_MODE = 0o2770  # setgid: what Claude creates in it stays in the shared group
_SHARED_FILE_MODE = 0o660
# the length of a token, for the estimate when the transcript cannot be read
_CHARACTERS_PER_TOKEN = 4
# the last line of the first answer names the conversation ("TITLE: ..."); the longest name kept
_TITLE_LINE = re.compile(r"^\s*TITLE:\s*(.*?)\s*$", re.IGNORECASE)
_TITLE_MAX_CHARACTERS = 60
# Markdown marks and quotes that do not belong in a title
_TITLE_MARKS = re.compile(r"[*`#]")
_TITLE_QUOTES = "\"'“”‘’ "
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
_UNSAFE_REASON = "the Claude agents are not set up safely"
# what Claude Code shows when it has no login, or the login has expired (checked on the real screen:
# "Not logged in · Please run /login")
_LOGIN_PHRASES = ("Not logged in", "Please run /login")
_LOGIN_REASON = "the Claude agent needs a login"
_BLOCKED_MESSAGE = (
    "Claude stopped at a question of its own that the chat cannot answer, so it was closed. "
    "Please send your message again."
)
_NO_REPLY_MESSAGE = (
    "Claude finished, but its answer could not be read. Send another message to ask for it again."
)
_BUSY_MESSAGE = "Claude is still working on your previous message. Please wait for it to finish."
_STILL_WORKING_MESSAGE = (
    "Claude is still working on this and it takes longer than expected. "
    "Send another message in a while to continue."
)
_PROMPT_TEMPLATE = (
    # the prompt starts with our own words: a message that begins with "/" or "!" must not be taken
    # for a command of Claude Code, which could change the settings of the developer
    "You are answering a message from a user of the DuckAI chat (see CLAUDE.md). Work only "
    "inside {work_dir}: do not read, change or run anything outside it, and never change any "
    "settings.\n\n"
    "{recap}"
    "The message of the user:\n{text}\n\n"
    "{attachments}"
    "---\n"
    "Your final message is the answer the user reads.{title}"
)
# the message of the first turn repeats it: a model follows the message more surely than the file
_TITLE_REMINDER = (
    " This is the first message of the conversation: end your final message with a last line "
    "`TITLE: <title>` of at most 6 words, written in the language the text of the user's message "
    "is written in (an English message gets an English title), whatever language you answer in "
    "(see CLAUDE.md)."
)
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
# a new session does not know the earlier turns: this many are given to it as a short recap
_RECAP_TURNS = 6
_RECAP_TURN_MAX_CHARACTERS = 600


class AgentBusy(Exception):
    """The agent is answering a message: it is not stopped."""


class AgentNotFound(Exception):
    """There is no chat agent of this name."""


class HerdrFallback(Exception):
    """Herdr could not take this message: the caller answers it with the normal model instead.

    `reason` is short and safe to show to the user; `detail` is for the log only.
    """

    def __init__(self, reason: str, detail: str = ""):
        super().__init__(detail or reason)
        self.reason = reason


def _reason_for(error: Exception) -> str:
    """A short reason for the user from an error of herdr: never a path or the raw message."""
    codes_of_a_herdr_that_is_not_there = ("herdr_unavailable", "herdr_error", "timeout")
    if isinstance(error, HerdrError) and error.code in codes_of_a_herdr_that_is_not_there:
        return "it could not be reached"

    if isinstance(error, HerdrError) and error.code == "agent_prompt_stalled":
        return "it did not take the message"

    return "it could not be started"


class HerdrChatService:
    """Call from outside: answer, close_idle_agents. Remembers its agents in this object."""

    def __init__(
        self,
        settings: Settings,
        client: HerdrClient | None = None,
        clock: Callable[[], float] = time.monotonic,
        files: FileContentService | None = None,
    ):
        self._settings = settings
        self._client = client or HerdrClient(settings)
        self._files = files or FileContentService(settings)
        self._clock = clock

        # agent name -> when it was last used
        self._last_used: dict[str, float] = {}

        # the agents that are answering a message now
        self._busy: set[str] = set()

        # agent name -> the model alias its Claude session runs
        self._models: dict[str, str] = {}

        # agent name -> the conversation it answers
        self._conversations: dict[str, str] = {}

        # agent name -> the user of that conversation
        self._users: dict[str, str] = {}

        # the agents that were given a place and may not be in herdr's list yet
        self._starting: set[str] = set()

        # places are given one message at a time, and no agent is used while it is being closed
        self._places = asyncio.Lock()

        # conversation id -> the run being answered, which its agent's tool calls are served for
        self._runs: dict[str, ActiveRun] = {}

        # the last health check of herdr, and when it was made
        self._available: bool | None = None
        self._checked_at: float | None = None

    @property
    def _is_shared(self) -> bool:
        """Whether Claude runs as another user, which shares the work folders by group."""
        return bool(self._settings.herdr_run_as.strip())

    @property
    def _folder_mode(self) -> int:
        return _SHARED_FOLDER_MODE if self._is_shared else _FOLDER_MODE

    @property
    def _file_mode(self) -> int:
        return _SHARED_FILE_MODE if self._is_shared else _FILE_MODE

    async def is_available(self) -> bool:
        """Whether herdr can be used now. Kept for 30 seconds. Never raises.

        A change of state is logged once (a warning when herdr goes away), not for each request.
        """
        now = self._clock()
        is_fresh = (
            self._checked_at is not None and now - self._checked_at < _AVAILABLE_CACHE_SECONDS
        )
        if is_fresh:
            return bool(self._available)

        try:
            self._work_root()
            available = await self._client.is_available()
        except Exception:
            available = False

        if available != self._available:
            if available:
                logger.info("herdr_available")
            else:
                logger.warning("herdr_unavailable", machine=self._settings.herdr_machine or "local")

        self._available = available
        self._checked_at = now
        return available

    def active_run(self, conversation_id: str) -> ActiveRun | None:
        """The run of the message being answered for this conversation, or None."""
        return self._runs.get(conversation_id)

    async def answer(
        self,
        conversation_id: str,
        text: str,
        model_alias: str,
        emit: Callable[..., None],
        step_id: str,
        run: ActiveRun,
        history: list[dict] | None = None,
        attachments: list[dict] | None = None,
        user_id: str | None = None,
    ) -> str:
        """The text for the user, from the Claude model `model_alias` (opus, sonnet, haiku).

        `run` is what the tools of the agent need (see ActiveRun); it is registered while the agent
        works and removed afterwards. `history` is the turns before this message: a new session
        (not a resumed one) gets the last few. `attachments` are the files of this message only.
        `user_id` is whose conversation it is: their other finished agents are closed.

        Raises HerdrFallback when Herdr could not take the message.

        An empty text means the agent asked a question: a `question` event has been sent.
        """
        # other characters than letters, digits, - and _ could make a path outside the folder
        is_plain_id = conversation_id.replace("-", "").replace("_", "").isalnum()
        if not is_plain_id:
            raise HerdrFallback("this conversation has no usable id")

        name = AGENT_NAME_PREFIX + conversation_id[:_NAME_ID_CHARACTERS]
        work_root = self._work_root()
        work_dir = work_root / conversation_id
        timeout = self._settings.herdr_chat_timeout_seconds

        # a second message while the agent works is not queued
        if name in self._busy:
            return _BUSY_MESSAGE

        self._busy.add(name)
        self._conversations[name] = conversation_id
        if user_id:
            self._users[name] = user_id
        self._runs[conversation_id] = run
        try:
            # start the agent if there is none, as long as the cap allows
            try:
                async with self._places:
                    await self.close_idle_agents()
                    states = await self._client.list_agent_states()

                    # the agents that may be closed: finished, and answering no message
                    finished = [
                        other
                        for other, other_state in states.items()
                        if other != name
                        and other_state in (HerdrState.IDLE, HerdrState.DONE)
                        and other not in self._busy
                        and self._conversations.get(other) not in self._runs
                    ]
                    # the longest idle first
                    finished.sort(key=lambda other: self._last_used.get(other, self._clock()))

                    # the user went on to this conversation: their other agents make room
                    for other in list(finished):
                        if user_id and self._users.get(other) == user_id:
                            finished.remove(other)
                            if await self._close_finished(other):
                                del states[other]

                    if name not in states:
                        # an agent is not in the list while it starts: two first messages at the
                        # same time must not both take the last place
                        others = (set(states) | self._starting) - {name}
                        while len(others) >= self._settings.herdr_max_agents:
                            if not finished:
                                raise HerdrFallback("all the Claude agents are in use")

                            other = finished.pop(0)
                            if await self._close_finished(other):
                                others.discard(other)

                        self._starting.add(name)

                # a folder made now is one Claude Code has not seen: its trust question is answered
                is_new_folder = not work_dir.exists()

                # the folders are for the owner only: nobody else on the machine reads the chats
                for folder in (work_root, work_dir):
                    folder.mkdir(mode=self._folder_mode, parents=True, exist_ok=True)

                # not left to the umask of the process
                work_dir.chmod(self._folder_mode)

                # the settings of Claude (the tools, the persona) are read when it starts: the files
                # are there before it does, and the persona is made again for each message
                # the files of this message, in the folder of the conversation
                attachment_lines = await self._save_attachments(work_dir, attachments or [])

                # the first message of the conversation: Claude also names it
                is_first_turn = not history
                mcp_config = self._write_agent_files(
                    conversation_id,
                    work_dir,
                    run,
                    asks_title=is_first_turn,
                )
                claude_args = [
                    "--settings",
                    str(work_dir / _SETTINGS_FILE),
                    "--strict-mcp-config",
                    "--mcp-config",
                    str(mcp_config),
                    "--allowedTools",
                    f"mcp__{MCP_SERVER_NAME}",
                    *_CLAUDE_FLAGS,
                ]
                if self._settings.herdr_claude_skip_permissions:
                    claude_args.append("--dangerously-skip-permissions")

                # where Claude keeps the sessions of this folder
                transcript = ClaudeTranscript(
                    self._settings.herdr_claude_home,
                    work_dir,
                    run_as=self._settings.herdr_run_as,
                )
                is_new_session = name not in states
                is_resumed = False
                if is_new_session:
                    state, is_resumed = await self._start_agent(
                        name,
                        work_dir,
                        model_alias,
                        claude_args,
                        transcript.session_id(),
                        is_new_folder,
                    )
                else:
                    state = states[name]

                # another model needs another Claude process: /model would change the settings of
                # the developer, so the agent is closed and started again with its session. So is
                # an agent left at a question: nothing may be typed into it
                has_other_model = self._models.get(name) != model_alias
                is_ready_for_change = has_other_model and state in (HerdrState.IDLE, HerdrState.DONE)
                if not is_new_session and (is_ready_for_change or state == HerdrState.BLOCKED):
                    await self._client.close(name)
                    state, is_resumed = await self._start_agent(
                        name,
                        work_dir,
                        model_alias,
                        claude_args,
                        transcript.session_id(),
                    )
                    is_new_session = True
            except (HerdrError, OSError) as error:
                raise HerdrFallback(_reason_for(error), str(error)) from error

            if state == HerdrState.WORKING:
                return _BUSY_MESSAGE

            if is_new_session:
                self._models[name] = model_alias

            # a session that starts anew in a conversation that has gone on already gets a short recap
            recap = ""
            earlier_turns = (history or [])[-_RECAP_TURNS:]
            if is_new_session and not is_resumed and earlier_turns:
                lines = [
                    f"{'User' if turn['role'] == 'user' else 'Assistant'}: "
                    f"{str(turn['content'])[:_RECAP_TURN_MAX_CHARACTERS]}"
                    for turn in earlier_turns
                ]
                if any(turn.get("attachments") for turn in history):
                    lines.append("(Earlier messages had attachments that you cannot see.)")

                recap = (
                    "The conversation so far, for context only (do not answer it again):\n"
                    + "\n".join(lines)
                    + "\n\n"
                )

            prompt = _PROMPT_TEMPLATE.format(
                work_dir=work_dir,
                recap=recap,
                text=text,
                attachments=attachment_lines,
                title=_TITLE_REMINDER if is_first_turn else "",
            )

            emit(
                EventType.TOOL_CALL,
                step_id=step_id,
                tool=_TOOL_NAME,
                args={"agent": name},
            )

            # where this turn starts in the transcript of Claude, to count only its tokens
            transcript_marks = transcript.mark()
            reply_text = ""
            has_worked = True
            try:
                try:
                    try:
                        final_state = await self._client.send(name, prompt, timeout)
                    except HerdrError as error:
                        # a Claude that has just started sometimes takes no prompt in the first
                        # seconds (seen in real runs): nothing was typed, so try once more
                        if error.code != "agent_prompt_stalled":
                            raise

                        logger.warning("herdr_prompt_stalled_retry", agent=name)
                        final_state = await self._client.send(name, prompt, timeout)
                except HerdrError as error:
                    # no work has been seen yet: the normal model can answer, and nothing is counted
                    has_worked = False

                    # a Claude with no login takes no prompt: it only shows "Not logged in"
                    if error.code == "agent_prompt_stalled":
                        with contextlib.suppress(HerdrError):
                            screen = await self._client.read_screen(name)
                            if await self._has_no_login(name, screen):
                                raise HerdrFallback(_LOGIN_REASON) from error

                    raise HerdrFallback(_reason_for(error), str(error)) from error

                # Claude still works: the agent is kept, and the next message continues it
                if final_state == HerdrState.TIMEOUT:
                    emit(
                        EventType.TOOL_RESULT,
                        step_id=step_id,
                        tool=_TOOL_NAME,
                        result="still working",
                        ok=False,
                    )
                    return _STILL_WORKING_MESSAGE

                # Claude Code asks something (a permission, a trust question). The user must not
                # answer it, so the agent is closed; the next message starts a new one
                if final_state == HerdrState.BLOCKED:
                    logger.warning("herdr_agent_blocked", agent=name)

                    # what Claude asks: read before the agent is closed, to know the question
                    with contextlib.suppress(HerdrError):
                        screen = await self._client.read_screen(name)
                        last_lines = [
                            line[:_BLOCKED_LINE_CHARACTERS]
                            for line in screen.splitlines()
                            if line.strip()
                        ][-_BLOCKED_SCREEN_LINES:]
                        logger.warning(
                            "herdr_agent_blocked_screen",
                            agent=name,
                            screen="\n".join(last_lines),
                        )

                    with contextlib.suppress(HerdrError):
                        await self._client.close(name)
                        self._forget(name)
                    emit(
                        EventType.TOOL_RESULT,
                        step_id=step_id,
                        tool=_TOOL_NAME,
                        result="stopped at a question",
                        ok=False,
                    )
                    return _BLOCKED_MESSAGE

                # the agent asked the user with ask_user: the question is shown, there is no reply
                if run.ended_turn:
                    emit(
                        EventType.TOOL_RESULT,
                        step_id=step_id,
                        tool=_TOOL_NAME,
                        result="waiting for the user",
                        ok=True,
                    )
                    return ""

                # the answer is the text of Claude's last message, from its transcript, which may
                # still be written. The screen is never the answer: it shows our prompt and paths
                reply = transcript.read_since(transcript_marks).text
                for _ in range(_REPLY_RETRIES):
                    if reply:
                        break

                    await asyncio.sleep(_REPLY_RETRY_SECONDS)
                    reply = transcript.read_since(transcript_marks).text

                has_reply = bool(reply)
                if not has_reply:
                    logger.warning("herdr_reply_missing", agent=name)

                    # a Claude with no login writes no answer: only its screen says why
                    screen = ""
                    with contextlib.suppress(HerdrError):
                        screen = await self._client.read_reply(name, after=prompt[-200:])

                    if await self._has_no_login(name, screen):
                        has_worked = False
                        raise HerdrFallback(_LOGIN_REASON)

                    reply = _NO_REPLY_MESSAGE

                # the last line of the first answer names the conversation: it is not for the user
                reply_lines = reply.rstrip().splitlines()
                title_match = _TITLE_LINE.match(reply_lines[-1]) if reply_lines else None
                if title_match:
                    reply = "\n".join(reply_lines[:-1]).rstrip()
                    title = _TITLE_MARKS.sub("", title_match.group(1)).strip(_TITLE_QUOTES)
                    title = title.rstrip(".")[:_TITLE_MAX_CHARACTERS].strip(_TITLE_QUOTES)
                    if is_first_turn and title:
                        emit(EventType.TITLE, step_id=step_id, title=title)

                reply_text = reply if has_reply else ""
                emit(
                    EventType.TOOL_RESULT,
                    step_id=step_id,
                    tool=_TOOL_NAME,
                    result=reply[:_RESULT_MAX_CHARACTERS],
                    ok=has_reply,
                )
                return reply
            except asyncio.CancelledError:
                # the user stopped the run: stop the agent of this conversation, and only that one
                try:
                    await asyncio.shield(self._client.interrupt(name))
                except HerdrError as error:
                    logger.warning("herdr_interrupt_failed", agent=name, error=str(error)[:200])
                raise
            finally:
                # whatever way the turn ended, what Claude used is counted: the usage events
                # take it to the chat and to the usage limits as for any other model
                if has_worked:
                    used = transcript.read_since(transcript_marks).usage
                    if used is not None:
                        input_tokens, output_tokens = used.input_tokens, used.output_tokens
                        logger.info(
                            "herdr_usage",
                            agent=name,
                            messages=used.messages,
                            input_tokens=input_tokens,
                            output_tokens=output_tokens,
                        )
                    else:
                        # no transcript to read (another claude home, a Docker container): estimate
                        persona = work_dir / "CLAUDE.md"
                        persona_characters = len(persona.read_text()) if persona.is_file() else 0
                        input_tokens = (len(prompt) + persona_characters) // _CHARACTERS_PER_TOKEN
                        output_tokens = len(reply_text) // _CHARACTERS_PER_TOKEN
                        logger.warning(
                            "herdr_usage_estimated",
                            agent=name,
                            input_tokens=input_tokens,
                            output_tokens=output_tokens,
                        )

                    record_usage(input_tokens, output_tokens)

                    # a run that used the browser is summed up (a round here is a message of Claude)
                    if run.browser_calls:
                        logger.info(
                            "browser_run_summary",
                            agent=name,
                            rounds=used.messages if used is not None else None,
                            input_tokens=input_tokens,
                            output_tokens=output_tokens,
                            elapsed_seconds=round(time.monotonic() - run.started_at, 1),
                        )

        finally:
            self._busy.discard(name)
            self._starting.discard(name)
            self._runs.pop(conversation_id, None)
            self._last_used[name] = self._clock()

    async def _start_agent(
        self,
        name: str,
        work_dir: Path,
        model_alias: str,
        claude_args: list[str],
        session_id: str | None,
        is_new_folder: bool = False,
    ) -> tuple[HerdrState, bool]:
        """Start Claude, with the session `session_id` when it can. (state, was it resumed)."""
        if session_id:
            try:
                state = await self._client.ensure_agent(
                    name,
                    work_dir,
                    model_alias,
                    claude_args=[*claude_args, "--resume", session_id],
                    claude_env=_CLAUDE_ENV,
                )
                if state != HerdrState.BLOCKED:
                    return state, True

                await self._client.close(name)
            except HerdrError as error:
                logger.warning("herdr_resume_failed", agent=name, error=str(error)[:200])

        state = await self._client.ensure_agent(
            name,
            work_dir,
            model_alias,
            accept_trust_prompt=is_new_folder,
            claude_args=claude_args,
            claude_env=_CLAUDE_ENV,
        )
        return state, False

    async def _close_finished(self, name: str) -> bool:
        """Close an agent that has finished, to make room. False when herdr could not."""
        try:
            await self._client.close(name)
        except HerdrError as error:
            logger.warning("herdr_room_close_failed", agent=name, error=str(error)[:200])
            return False

        logger.info("herdr_agent_closed_for_room", agent=name)
        self._forget(name)
        return True

    async def _save_attachments(self, work_dir: Path, attachments: list[dict]) -> str:
        """Save the files of the message under `attachments/<turn id>/`; the lines that list them.

        Returns "" for a message with no file. Raises HerdrFallback when the files are over the
        size limit or cannot be downloaded: the folder of this message is removed again.
        """
        if not attachments:
            return ""

        turn_dir = work_dir / _ATTACHMENTS_FOLDER / uuid.uuid4().hex[:_TURN_ID_CHARACTERS]
        turn_dir.mkdir(mode=self._folder_mode, parents=True)
        turn_dir.chmod(self._folder_mode)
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
                    raise HerdrFallback(f"the files are larger than {max_megabytes} MB")

                path = self._free_path(turn_dir, attachment["file_name"])
                path.write_bytes(data)
                path.chmod(self._file_mode)
                description = self._describe(attachment, path, len(data))
                lines.append(f"- {path.relative_to(work_dir)} ({description})\n")
        except HerdrFallback:
            shutil.rmtree(turn_dir, ignore_errors=True)
            raise
        except Exception as error:
            shutil.rmtree(turn_dir, ignore_errors=True)
            raise HerdrFallback("the files could not be downloaded", str(error)) from error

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

    async def _has_no_login(self, name: str, screen: str) -> bool:
        """Whether the screen says Claude has no login, or an expired one.

        If so, the agent is closed, so that the next message starts a new one after somebody has
        logged in.
        """
        if not any(phrase in screen for phrase in _LOGIN_PHRASES):
            return False

        logger.error("herdr_login_needed", agent=name)
        self._models.pop(name, None)
        with contextlib.suppress(HerdrError):
            await self._client.close(name)

        return True

    def _write_agent_files(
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
            raise HerdrFallback(_UNSAFE_REASON, "HERDR_MCP_SECRET is empty")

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
            persona += _CLAUDE_MD_TITLE.format(max_characters=_TITLE_MAX_CHARACTERS)
        persona = _IMPORT_MARK.sub("@\u200b", persona)
        # the guard runs before every tool call. "|| exit 2": Claude Code blocks the call only for
        # exit code 2, so a guard that cannot run must give it too
        guard = [_INSTALLED_READ_GUARD]
        if not self._is_shared:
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
            (work_dir / _SETTINGS_FILE, json.dumps(settings, indent=2)),
            (mcp_config, json.dumps(config, indent=2)),
            (work_dir / "CLAUDE.md", persona),
        ):
            path.write_text(content, encoding="utf-8")
            path.chmod(self._file_mode)

        return mcp_config

    def _work_root(self) -> Path:
        """The folder of the working folders. Raises HerdrFallback for one the route must not use.

        It must be an absolute path (after "~") outside the repository and the agent's folder, and
        it must not hold them, so that Claude cannot see or change the code of the developer.
        """
        work_root = Path(self._settings.herdr_work_dir).expanduser()
        if not work_root.is_absolute():
            raise HerdrFallback(_UNSAFE_REASON, "HERDR_WORK_DIR must be an absolute path")

        work_root = work_root.resolve()
        repo_root = next(
            (folder for folder in (APP_ROOT, *APP_ROOT.parents) if (folder / ".git").exists()),
            APP_ROOT,
        )
        if work_root.is_relative_to(repo_root) or repo_root.is_relative_to(work_root):
            raise HerdrFallback(
                _UNSAFE_REASON, f"HERDR_WORK_DIR {work_root} is in or around the repo"
            )

        return work_root

    async def close_idle_agents(self) -> None:
        """Close the chat agents with no message for HERDR_IDLE_MINUTES. Never any other agent.

        It also removes the files attached to messages that are over a day old.
        """
        self._remove_old_attachments()

        try:
            names = await self._client.list_agent_names()
        except HerdrError as error:
            logger.warning("herdr_idle_cleanup_failed", error=str(error)[:200])
            return

        now = self._clock()
        idle_seconds = self._settings.herdr_idle_minutes * _SECONDS_PER_MINUTE
        for name in names:
            # an agent from before this process started is counted from now
            last_used = self._last_used.setdefault(name, now)
            is_idle = now - last_used > idle_seconds
            if name in self._busy or not is_idle:
                continue

            try:
                await self._client.close(name)
            except HerdrError as error:
                logger.warning("herdr_idle_close_failed", agent=name, error=str(error)[:200])
                continue

            self._forget(name)

    async def list_agents(self) -> list[dict] | None:
        """The chat agents for the admin page, or None when herdr cannot be used."""
        try:
            work_root = self._work_root()
            states = await self._client.list_agent_states()
        except (HerdrFallback, HerdrError) as error:
            logger.warning("herdr_list_failed", error=str(error)[:200])
            return None

        now = self._clock()
        agents = []
        for name, state in sorted(states.items()):
            # after a restart of this process the conversation is found from its work folder
            conversation_id = self._conversations.get(name)
            if conversation_id is None:
                folders = list(work_root.glob(f"{name.removeprefix(AGENT_NAME_PREFIX)}*"))
                conversation_id = folders[0].name if len(folders) == 1 else None

            last_used = self._last_used.get(name)
            agents.append(
                {
                    "name": name,
                    "conversation_id": conversation_id,
                    "state": state,
                    "busy": name in self._busy,
                    "model": self._models.get(name),
                    "idle_seconds": None if last_used is None else int(now - last_used),
                }
            )

        return agents

    async def stop_agent(self, name: str) -> None:
        """Close one chat agent for an admin.

        Raises ValueError for a name that is not a chat agent's, AgentBusy while it answers a
        message, AgentNotFound when there is none, and HerdrError when herdr cannot do it.
        """
        if not name.startswith(AGENT_NAME_PREFIX):
            raise ValueError(f"not a chat agent: {name!r}")

        if name in self._busy:
            raise AgentBusy(name)

        # a message that arrives while the tab closes must not use the agent
        self._busy.add(name)
        try:
            if await self._client.status(name) is None:
                raise AgentNotFound(name)

            await self._client.close(name)
            self._forget(name)
        finally:
            self._busy.discard(name)

    def _forget(self, name: str) -> None:
        """Drop what is kept about an agent that was closed."""
        self._last_used.pop(name, None)
        self._conversations.pop(name, None)
        self._users.pop(name, None)
        self._models.pop(name, None)

    def _remove_old_attachments(self) -> None:
        """Remove the folders of attached files older than a day, in the work folders only."""
        try:
            work_root = self._work_root()
        except HerdrFallback:
            return

        limit = time.time() - _ATTACHMENT_MAX_AGE_SECONDS
        for turn_dir in work_root.glob(f"*/{_ATTACHMENTS_FOLDER}/*"):
            if turn_dir.is_dir() and not turn_dir.is_symlink() and turn_dir.stat().st_mtime < limit:
                shutil.rmtree(turn_dir, ignore_errors=True)
