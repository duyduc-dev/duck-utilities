"""Answers a chat message with Claude Code, run headless: one `claude --print` process for each message.

The process writes the events of its turn (`--output-format stream-json`), so the text reaches the
user as it is written, a tool shows while it runs, and the usage is the one Claude reports. A
conversation goes on with `--resume <session id>`; Claude keeps the sessions in its own folder.

The agent has the tools of the chat through an MCP server (claude_mcp_server.py): while a message
is being answered its run is registered here, and a tool call of the agent is served for that run.

No question can block it: with `--permission-prompts none` a tool that is not allowed is refused,
and nobody is asked. Safety: the user writes what Claude is told, so Claude Code itself is limited
to its work folder (see ClaudeWorkFolder): no shell, no editor, no Chrome, a PreToolUse hook that
blocks every read outside the folder, and the `@file` mentions switched off. Nothing the user types
is ever part of a command line: the message goes in on the input.
"""

import asyncio
import contextlib
import json
import os
import re
import shutil
import time
from collections.abc import Awaitable, Callable
from pathlib import Path

from src.core.config import Settings
from src.core.events import EventType
from src.core.logging import get_logger
from src.llm.usage import record_usage
from src.services.chat.chat_tools import MCP_SERVER_NAME, ActiveRun
from src.services.chat.claude_errors import LOGIN_PHRASES, LOGIN_REASON, ClaudeFallback
from src.services.chat.claude_prompt import (
    PROMPT_TEMPLATE,
    TITLE_REMINDER,
    build_recap,
)
from src.services.chat.claude_stream import ClaudeStreamMapper
from src.services.chat.claude_work_folder import SETTINGS_FILE, ClaudeWorkFolder

logger = get_logger(__name__)

_BUSY_MESSAGE = "Claude is still working on your previous message. Please wait for it to finish."
_TIMEOUT_NOTE = (
    "Claude took longer than expected, so it was stopped. "
    "Send another message to continue."
)
_SESSION_FILE = ".claude-session"
_SESSION_ID = re.compile(r"^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$")
_LOG_ID_CHARACTERS = 8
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
# a `--model` alias: letters, digits, dots and dashes only
_ALIAS_PATTERN = re.compile(r"^[a-z0-9][a-z0-9.-]{0,39}$")
# a user name for HERDR_RUN_AS: it is an argument of sudo
_USER_PATTERN = re.compile(r"^[a-z_][a-z0-9_-]{0,31}$")
# what Claude Code says for a session id it does not have (a folder that was cleaned)
_NO_SESSION_PHRASE = "No conversation found"
# one line of stream-json can be long (the list of tools, a page): the reader allows it
_LINE_LIMIT_BYTES = 16 * 1024 * 1024
_STOP_GRACE_SECONDS = 5
# what the Claude of the Docker image also gets (it runs as another user, through sudo)
_RUN_AS_ENV = {
    "LANG": "C.UTF-8",
    "DISABLE_AUTOUPDATER": "1",
    "DISABLE_TELEMETRY": "1",
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
    "NODE_OPTIONS": "--max-old-space-size=384",
}
_STDERR_LOG_CHARACTERS = 300

# starts the process: (the command, its environment, its folder) -> the process
Spawn = Callable[[list[str], dict[str, str], Path], Awaitable[asyncio.subprocess.Process]]


async def _spawn_process(command: list[str], env: dict[str, str], cwd: Path):
    return await asyncio.create_subprocess_exec(
        *command,
        cwd=cwd,
        env=env,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        limit=_LINE_LIMIT_BYTES,
    )


class ClaudeHeadlessChatService:
    """Call from outside: answer, is_available, active_run. Remembers its sessions in this object.

    It sends the text to the client while it is written, so the caller must not send the returned
    text again.
    """

    def __init__(
        self,
        settings: Settings,
        spawn: Spawn | None = None,
        runs: dict[str, ActiveRun] | None = None,
        folders: ClaudeWorkFolder | None = None,
    ):
        self._settings = settings
        self._spawn = spawn or _spawn_process
        self._folders = folders or ClaudeWorkFolder(settings)

        # the conversations that are answering a message now
        self._busy: set[str] = set()

        # conversation id -> the run being answered, which the tool calls of its agent are served for
        # (given by the caller when the MCP server must find it in another place)
        self._runs: dict[str, ActiveRun] = runs if runs is not None else {}

        # conversation id -> the session id of Claude, to go on with `--resume`
        self._sessions: dict[str, str] = {}

    async def is_available(self) -> bool:
        """Whether `claude` can be run here. A plain check, no process is started."""
        return shutil.which("claude") is not None and bool(self._settings.herdr_mcp_secret)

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
    ) -> str:
        """The text for the user, written by Claude (`model_alias`: opus, sonnet, haiku).

        The text, the thinking and the tools reach the client through `emit` as they happen. The
        returned text is what was shown. An empty text means the agent asked a question.

        Raises ClaudeFallback when Claude could not answer at all: the normal model then does.
        """
        is_plain_id = conversation_id.replace("-", "").replace("_", "").isalnum()
        if not is_plain_id:
            raise ClaudeFallback("this conversation has no usable id")

        if model_alias is not None and not _ALIAS_PATTERN.match(model_alias):
            raise ClaudeFallback("this Claude model has no usable name")

        run_as = self._settings.herdr_run_as.strip()
        if run_as and not _USER_PATTERN.match(run_as):
            raise ClaudeFallback("the Claude user of this server has no usable name")

        # a second message while Claude works is not queued
        if conversation_id in self._busy:
            return _BUSY_MESSAGE

        self._busy.add(conversation_id)
        self._runs[conversation_id] = run
        try:
            # the folders are for the owner only: nobody else on the machine reads the chats
            work_root = self._folders.root()
            work_dir = work_root / conversation_id
            for folder in (work_root, work_dir):
                folder.mkdir(mode=self._folders.folder_mode, parents=True, exist_ok=True)

            work_dir.chmod(self._folders.folder_mode)
            self._folders.remove_old_attachments()

            attachment_lines = await self._folders.save_attachments(work_dir, attachments or [])
            is_first_turn = not history
            mcp_config = self._folders.write_agent_files(
                conversation_id,
                work_dir,
                run,
                asks_title=is_first_turn,
            )

            # the session of this conversation: kept here, or in its folder after a restart
            session_id = self._sessions.get(conversation_id)
            session_file = work_dir / _SESSION_FILE
            if session_id is None and session_file.is_file():
                saved = session_file.read_text().strip()
                session_id = saved if _SESSION_ID.match(saved) else None

            # a session that has been lost starts again with a short recap of the conversation
            for attempt in range(2):
                prompt = PROMPT_TEMPLATE.format(
                    work_dir=work_dir,
                    recap="" if session_id else build_recap(history),
                    text=text,
                    attachments=attachment_lines,
                    title=TITLE_REMINDER if is_first_turn else "",
                )
                mapper = ClaudeStreamMapper(emit, step_id, wants_title=is_first_turn)
                outcome = await self._run_claude(
                    work_dir,
                    mcp_config,
                    model_alias,
                    session_id,
                    prompt,
                    mapper,
                    run,
                    conversation_id,
                )

                lost_session = (
                    session_id is not None
                    and attempt == 0
                    and not mapper.text
                    and _NO_SESSION_PHRASE in outcome
                )
                if not lost_session:
                    break

                logger.warning("claude_headless_session_lost", conversation=conversation_id[:_LOG_ID_CHARACTERS])
                self._sessions.pop(conversation_id, None)
                session_file.unlink(missing_ok=True)
                session_id = None

            if mapper.session_id:
                self._sessions[conversation_id] = mapper.session_id
                session_file.write_text(mapper.session_id)
                session_file.chmod(self._folders.file_mode)

            mapper.finish()
            if mapper.title and is_first_turn:
                emit(EventType.TITLE, step_id=step_id, title=mapper.title)

            self._log_summary(conversation_id, mapper, run)

            # the agent asked the user with ask_user: the question is shown, there is no reply
            if run.ended_turn:
                return ""

            result = mapper.result or {}
            has_failed = bool(result.get("is_error")) or mapper.result is None
            if has_failed and not mapper.text:
                if outcome == "timeout":
                    raise ClaudeFallback("it took too long")

                if any(phrase in outcome for phrase in LOGIN_PHRASES):
                    logger.error("claude_login_needed")
                    raise ClaudeFallback(LOGIN_REASON)

                logger.warning("claude_headless_failed", detail=outcome[:_STDERR_LOG_CHARACTERS])
                raise ClaudeFallback("it could not be started", outcome)

            if outcome == "timeout":
                emit(EventType.TOKEN, step_id=step_id, text=f"\n\n{_TIMEOUT_NOTE}")
                return f"{mapper.text}\n\n{_TIMEOUT_NOTE}"

            return mapper.text
        finally:
            self._busy.discard(conversation_id)
            self._runs.pop(conversation_id, None)

    async def _run_claude(
        self,
        work_dir: Path,
        mcp_config: Path,
        model_alias: str | None,
        session_id: str | None,
        prompt: str,
        mapper: ClaudeStreamMapper,
        run: ActiveRun,
        conversation_id: str,
    ) -> str:
        """Run one turn and feed the events to `mapper`. Returns "" when the turn ended by itself,
        "timeout", or what Claude said on its error output (or in its result) when it failed.
        """
        command = [
            "claude",
            "--print",
            "--output-format",
            "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--settings",
            str(work_dir / SETTINGS_FILE),
            "--strict-mcp-config",
            "--mcp-config",
            str(mcp_config),
            "--allowedTools",
            f"mcp__{MCP_SERVER_NAME}",
            *_CLAUDE_FLAGS,
        ]
        if self._settings.herdr_claude_skip_permissions:
            command.append("--dangerously-skip-permissions")
        else:
            # nobody answers a question here: a tool that is not allowed is refused
            command += ["--permission-prompts", "none"]

        if model_alias:
            command += ["--model", model_alias]

        if session_id:
            command += ["--resume", session_id]

        env = {**os.environ, **_CLAUDE_ENV}
        run_as = self._settings.herdr_run_as.strip()
        if run_as:
            # sudo gives the other user a clean environment: only these variables reach Claude, so
            # nothing of the agent's secrets does (docker/sudoers allows `claude` with SETENV)
            assignments = [f"{key}={value}" for key, value in {**_RUN_AS_ENV, **_CLAUDE_ENV}.items()]
            command = ["sudo", "-n", "-u", run_as, "-H", *assignments, *command]
            env = {"PATH": os.environ.get("PATH", "")}

        try:
            process = await self._spawn(command, env, work_dir)
        except OSError as error:
            raise ClaudeFallback("it could not be started", str(error)) from error

        stderr_task = asyncio.create_task(process.stderr.read())
        timeout = self._settings.herdr_chat_timeout_seconds
        outcome = ""
        try:
            # the message goes in on the input, so it is never part of a command line
            process.stdin.write(prompt.encode())
            await process.stdin.drain()
            process.stdin.close()

            try:
                async with asyncio.timeout(timeout):
                    async for line in process.stdout:
                        mapper.handle(_parse(line))

                        # ask_user ends the turn: the answer comes with the next message
                        if run.ended_turn:
                            break
            except TimeoutError:
                outcome = "timeout"
        finally:
            # also when the user stopped the run: the process of this conversation is stopped
            await asyncio.shield(_stop(process))
            error_output = ""
            with contextlib.suppress(Exception):
                error_output = (await asyncio.wait_for(stderr_task, 1)).decode(errors="replace")

        if outcome:
            return outcome

        result = mapper.result or {}
        return " ".join(
            part
            for part in (str(result.get("result") or "") if result.get("is_error") else "", error_output)
            if part
        )

    def _log_summary(self, conversation_id: str, mapper: ClaudeStreamMapper, run: ActiveRun) -> None:
        """What the turn used, as Claude reports it, added to the run's total."""
        usage = mapper.usage
        if usage is None:
            return

        logger.info(
            "claude_usage",
            agent=conversation_id[:_LOG_ID_CHARACTERS],
            route="headless",
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            cache_creation_input_tokens=usage.cache_creation_input_tokens,
            cache_read_input_tokens=usage.cache_read_input_tokens,
        )
        record_usage(usage.input_tokens, usage.output_tokens)

        if run.browser_calls:
            logger.info(
                "browser_run_summary",
                agent=conversation_id[:_LOG_ID_CHARACTERS],
                input_tokens=usage.input_tokens,
                output_tokens=usage.output_tokens,
                elapsed_seconds=round(time.monotonic() - run.started_at, 1),
            )


def _parse(line: bytes) -> dict:
    """One line of stream-json. A line that is not JSON (a stray message) is an empty event."""
    try:
        event = json.loads(line)
    except ValueError:
        return {}

    return event if isinstance(event, dict) else {}


async def _stop(process: asyncio.subprocess.Process) -> None:
    """End the process if it still runs: asked first, then killed."""
    if process.returncode is not None:
        return

    with contextlib.suppress(ProcessLookupError):
        process.terminate()

    try:
        await asyncio.wait_for(process.wait(), _STOP_GRACE_SECONDS)
    except TimeoutError:
        with contextlib.suppress(ProcessLookupError):
            process.kill()
        await process.wait()
