"""Runs the herdr command line to control Claude agents in Herdr tabs.

Every call is `herdr [--machine <label>] <args>`, started without a shell: each argument is one
item of a list, so the user's text can never become a command. The agents of the chat are named
`duck-chat-<8 characters>`; anything that stops or closes an agent refuses any other name, so the
agents of the developer (leader, py-agent, backend, ...) can never be touched from here.
"""

import asyncio
import json
import re
import shlex
from enum import StrEnum
from pathlib import Path

from src.core.config import Settings
from src.core.logging import get_logger

logger = get_logger(__name__)

AGENT_NAME_PREFIX = "duck-chat-"
# the workspace made for the chat agents when the Herdr server has none
_WORKSPACE_LABEL = "duck-chat-workspace"

# the most output of the herdr command, and of a reply, that is kept
_MAX_OUTPUT_CHARACTERS = 100_000
# the rows of the terminal read when the reply is not in its file
_SCREEN_LINES = 300
# how long the agent may take to start, and to take a command that is not a prompt
_START_TIMEOUT_MS = 60_000
# how often to ask whether herdr has detected Claude in the new pane
_START_POLL_SECONDS = 1
# the health check must be quick: it runs when the list of models is made
_HEALTH_TIMEOUT_SECONDS = 5
_COMMAND_TIMEOUT_SECONDS = 30
# the commands that print nothing when they work (checked against the real herdr): an empty output
# is success for these and a "bad output" error for any other command
_PRINTS_NOTHING = (
    ("pane", "run"),
    ("pane", "send-text"),
    ("pane", "send-keys"),
)
# the question Claude Code asks in a folder it has not seen: the lines that name it (checked against
# the real screen). Only a screen with all of them is taken for it.
_TRUST_PROMPT_PHRASES = (
    "Is this a project you created or one you trust?",
    "Yes, I trust this folder",
)
# how long to wait for Claude to leave the trust question after it was answered
_TRUST_TIMEOUT_SECONDS = 30
# a `claude --model` alias: letters, digits, dots and dashes only, because it is typed into a shell
_ALIAS_PATTERN = re.compile(r"^[a-z0-9.-]{1,40}$")
# a user name for HERDR_RUN_AS: it is an argument of sudo
_USER_PATTERN = re.compile(r"^[a-z_][a-z0-9_-]{0,31}$")


class HerdrState(StrEnum):
    """What herdr says an agent is doing. `timeout` is ours: the wait ended before it settled."""

    IDLE = "idle"
    DONE = "done"
    WORKING = "working"
    BLOCKED = "blocked"
    UNKNOWN = "unknown"
    TIMEOUT = "timeout"


class HerdrError(Exception):
    """Herdr could not do it. `code` is the error code of herdr (for example agent_not_found)."""

    def __init__(self, code: str, message: str = ""):
        super().__init__(f"{code}: {message}" if message else code)
        self.code = code
        self.message = message


class HerdrClient:
    """Call from outside: ensure_agent, send, answer, read_reply, read_screen, interrupt, close."""

    def __init__(self, settings: Settings):
        self._settings = settings

    async def is_available(self) -> bool:
        """Whether herdr runs and answers for the configured machine. Never raises."""
        try:
            await self._run(["agent", "list"], timeout_seconds=_HEALTH_TIMEOUT_SECONDS)
        except HerdrError:
            return False

        return True

    async def list_agent_names(self) -> list[str]:
        """The names of the chat agents that exist, and only those."""
        result = await self._run(["agent", "list"])
        names = [agent.get("name") or "" for agent in result.get("agents", [])]

        return [name for name in names if name.startswith(AGENT_NAME_PREFIX)]

    async def status(self, name: str) -> HerdrState | None:
        """What the agent is doing, or None when there is no agent of this name."""
        try:
            result = await self._run(["agent", "get", name])
        except HerdrError as error:
            if error.code == "agent_not_found":
                return None

            raise

        return self._state(result["agent"].get("agent_status"))

    async def ensure_agent(
        self,
        name: str,
        work_dir: Path,
        model_alias: str | None = None,
        accept_trust_prompt: bool = False,
        claude_args: list[str] | None = None,
        claude_env: dict[str, str] | None = None,
    ) -> HerdrState:
        """Start a Claude agent in its own tab, working in `work_dir`, unless it already runs.

        `herdr agent start` cannot pass a model, so Claude is typed into the pane
        (`claude --model <alias>`), then the agent is named.

        `accept_trust_prompt` is for a folder the caller has just made itself: Claude Code asks
        whether to trust a folder it has not seen, and that question is answered with "Yes". Any
        other question the agent shows is left to the user. `claude_args` are more options for
        `claude` and `claude_env` are environment variables for it, only for this Claude: both
        are quoted one by one, because the command is typed into a shell.
        """
        self._check_name(name)
        if model_alias is not None:
            self._check_alias(model_alias)

        state = await self.status(name)
        if state is not None:
            return state

        create_tab = [
            "tab",
            "create",
            "--cwd",
            str(work_dir),
            "--label",
            name,
            "--no-focus",
        ]
        try:
            tab = await self._run(create_tab)
        except HerdrError as error:
            # a Herdr server that was just started (the Docker image) has no workspace yet to put
            # a tab in: make one, for the chat agents only, and try again
            if error.code != "workspace_not_found":
                raise

            await self._run(
                [
                    "workspace",
                    "create",
                    "--cwd",
                    str(work_dir),
                    "--label",
                    _WORKSPACE_LABEL,
                    "--no-focus",
                ]
            )
            tab = await self._run(create_tab)
        tab_id = tab["tab"]["tab_id"]
        pane_id = tab["root_pane"]["pane_id"]
        command = f"claude --model {model_alias}" if model_alias else "claude"
        for variable in claude_env or {}:
            self._check_variable(variable)
        assignments = [f"{name}={shlex.quote(value)}" for name, value in (claude_env or {}).items()]
        command = " ".join([*assignments, command])
        for argument in claude_args or []:
            command += f" {shlex.quote(argument)}"
        try:
            await self._run(["pane", "run", pane_id, command])

            # herdr knows the pane as an agent only once it has detected Claude in it
            loop = asyncio.get_running_loop()
            deadline = loop.time() + _START_TIMEOUT_MS / 1000
            while True:
                remaining_ms = max(int((deadline - loop.time()) * 1000), 1)
                try:
                    await self._run(
                        ["agent", "wait", pane_id, "--timeout", str(remaining_ms)],
                        timeout_seconds=remaining_ms // 1000 + _COMMAND_TIMEOUT_SECONDS,
                    )
                    break
                except HerdrError as error:
                    is_not_detected_yet = error.code == "agent_not_found"
                    if not is_not_detected_yet or loop.time() >= deadline:
                        raise

                    await asyncio.sleep(_START_POLL_SECONDS)

            await self._run(["agent", "rename", pane_id, name])
            if accept_trust_prompt:
                await self._accept_trust_prompt(name, pane_id)
        except HerdrError:
            # no half-made tab is left behind
            await self._run(["tab", "close", tab_id], ignore_errors=True)
            raise

        return await self.status(name) or HerdrState.UNKNOWN

    async def send(self, name: str, text: str, timeout_seconds: int) -> HerdrState:
        """Give the agent a prompt and wait until it is idle, done or blocked, or the time is up."""
        self._check_name(name)
        try:
            await self._run(
                [
                    "agent",
                    "prompt",
                    name,
                    text,
                    "--wait",
                    "--until",
                    "idle",
                    "--until",
                    "done",
                    "--until",
                    "blocked",
                    "--timeout",
                    str(timeout_seconds * 1000),
                ],
                timeout_seconds=timeout_seconds + _COMMAND_TIMEOUT_SECONDS,
            )
        except HerdrError as error:
            if error.code == "timeout":
                return HerdrState.TIMEOUT

            if error.code == "agent_blocked":
                return HerdrState.BLOCKED

            raise

        return await self.status(name) or HerdrState.UNKNOWN

    async def _accept_trust_prompt(self, name: str, pane_id: str) -> None:
        """Choose "Yes, I trust this folder" when the agent shows exactly that question."""
        if await self.status(name) != HerdrState.BLOCKED:
            return

        screen = await self.read_screen(name)
        if not all(phrase in screen for phrase in _TRUST_PROMPT_PHRASES):
            return

        # "No, exit" is the first option and is selected: Down moves to "Yes", Enter confirms
        await self._run(["pane", "send-keys", pane_id, "down"])
        await self._run(["pane", "send-keys", pane_id, "enter"])
        logger.info("herdr_trust_prompt_accepted", agent=name)

        loop = asyncio.get_running_loop()
        deadline = loop.time() + _TRUST_TIMEOUT_SECONDS
        while await self.status(name) == HerdrState.BLOCKED:
            if loop.time() >= deadline:
                raise HerdrError("timeout", "Claude did not leave the trust question")

            await asyncio.sleep(_START_POLL_SECONDS)

    async def wait(self, name: str, timeout_seconds: int) -> HerdrState:
        """Wait until the agent is idle, done or blocked, or the time is up."""
        self._check_name(name)
        try:
            await self._run(
                [
                    "agent",
                    "wait",
                    name,
                    "--timeout",
                    str(timeout_seconds * 1000),
                ],
                timeout_seconds=timeout_seconds + _COMMAND_TIMEOUT_SECONDS,
            )
        except HerdrError as error:
            if error.code == "timeout":
                return HerdrState.TIMEOUT

            raise

        return await self.status(name) or HerdrState.UNKNOWN

    async def answer(self, name: str, text: str) -> None:
        """Type the text into the question a blocked agent shows, and press Enter."""
        self._check_name(name)
        agent = await self._run(["agent", "get", name])
        pane_id = agent["agent"]["pane_id"]
        # a first character that herdr takes for an option ("-") or Claude for a command ("/", "!",
        # "#") is kept from doing so by a space before it ("--" would be typed as text)
        safe_text = f" {text}" if text.startswith(("-", "/", "!", "#")) else text
        await self._run(["pane", "send-text", pane_id, safe_text])
        await self._run(["pane", "send-keys", pane_id, "enter"])

    async def read_reply(self, name: str, after: str = "") -> str:
        """The reply as the screen of the agent shows it, after the text `after`.

        It is the fallback: the answer is normally read from the transcript of Claude.
        """
        screen = await self.read_screen(name)
        marker = screen.rfind(after) if after else -1
        if marker >= 0:
            screen = screen[marker + len(after) :]

        return screen.strip()

    async def read_screen(self, name: str) -> str:
        """The recent text of the terminal of the agent."""
        self._check_name(name)
        output = await self._run(
            [
                "agent",
                "read",
                name,
                "--source",
                "recent-unwrapped",
                "--lines",
                str(_SCREEN_LINES),
            ],
            as_text=True,
        )

        return output["text"]

    async def interrupt(self, name: str) -> None:
        """Press Escape in the agent, to stop what it is doing."""
        self._check_name(name)
        await self._run(["agent", "send-keys", name, "esc"])

    async def close(self, name: str) -> None:
        """Close the tab of the agent."""
        self._check_name(name)
        agent = await self._run(["agent", "get", name])
        await self._run(["tab", "close", agent["agent"]["tab_id"]])

    @staticmethod
    def _check_variable(variable: str) -> None:
        """Refuse a name that is not a plain environment variable name: it is typed into a shell."""
        if not re.fullmatch(r"[A-Z_][A-Z0-9_]{0,60}", variable):
            raise ValueError(f"not a plain variable name: {variable!r}")

    @staticmethod
    def _check_name(name: str) -> None:
        """Refuse any agent that is not one of the chat's."""
        if not name.startswith(AGENT_NAME_PREFIX):
            raise ValueError(f"not a chat agent: {name!r}")

    @staticmethod
    def _check_alias(model_alias: str) -> None:
        """Refuse a model alias that is not a plain word: it is typed into a shell."""
        if not _ALIAS_PATTERN.match(model_alias):
            raise ValueError(f"not a model alias: {model_alias!r}")

    @staticmethod
    def _state(status: str | None) -> HerdrState:
        try:
            return HerdrState(status)
        except ValueError:
            return HerdrState.UNKNOWN

    async def _run(
        self,
        args: list[str],
        *,
        as_text: bool = False,
        ignore_errors: bool = False,
        timeout_seconds: int = _COMMAND_TIMEOUT_SECONDS,
    ) -> dict:
        """Run herdr and give its `.result`. as_text: the output as {"text": ...} (no JSON)."""
        command = ["herdr"]
        run_as = self._settings.herdr_run_as.strip()
        if run_as:
            # the Herdr (and Claude) of another user: sudoers lets this user run only herdr as it
            if not _USER_PATTERN.match(run_as):
                raise HerdrError("herdr_unavailable", "HERDR_RUN_AS is not a user name")

            command = ["sudo", "-n", "-u", run_as, "-H", *command]
        machine = self._settings.herdr_machine.strip()
        if machine:
            command += ["--machine", machine]
        command += args

        try:
            process = await asyncio.create_subprocess_exec(
                *command,
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await asyncio.wait_for(process.communicate(), timeout_seconds)
        except TimeoutError:
            process.kill()
            if ignore_errors:
                return {}
            raise HerdrError("timeout", "herdr did not answer in time") from None
        except OSError as error:
            if ignore_errors:
                return {}
            raise HerdrError("herdr_unavailable", str(error)) from error

        if process.returncode != 0:
            if ignore_errors:
                return {}
            raise self._error(stderr.decode(errors="replace")[:_MAX_OUTPUT_CHARACTERS])

        output = stdout.decode(errors="replace")[:_MAX_OUTPUT_CHARACTERS]
        if as_text:
            return {"text": output}

        if not output.strip() and tuple(args[:2]) in _PRINTS_NOTHING:
            return {}

        try:
            return json.loads(output)["result"]
        except (ValueError, KeyError, TypeError) as error:
            raise HerdrError("bad_output", "herdr did not give JSON with a result") from error

    @staticmethod
    def _error(stderr: str) -> HerdrError:
        """The error of herdr: {"error": {"code", "message"}} on stderr, or plain text."""
        try:
            error = json.loads(stderr)["error"]
            return HerdrError(error.get("code") or "herdr_error", error.get("message") or "")
        except (ValueError, KeyError, TypeError, AttributeError):
            return HerdrError("herdr_error", stderr.strip()[:500])
