"""The Herdr chat route, with a fake `herdr` command: no real Herdr, no real tabs."""

import asyncio
import json
import os
import re
import stat
import subprocess
import sys
import time
import uuid
from pathlib import Path

import pytest
from structlog.testing import capture_logs

from src.clients import herdr_client
from src.clients.herdr_client import HerdrClient, HerdrError
from src.core.config import Settings
from src.core.events import EventType
from src.llm.catalog import ModelCatalog
from src.llm.claude_agent_models import CLAUDE_AGENT_MODELS
from src.llm.usage import metered
from src.services.chat import claude_transcript, herdr_chat_service
from src.services.chat.chat_tools import (
    MCP_SERVER_NAME,
    MCP_TOOL_PREFIX,
    ActiveRun,
    BuiltTools,
)
from src.services.chat.claude_transcript import ClaudeTranscript
from src.services.chat.herdr_chat_service import HerdrChatService, HerdrFallback
from src.services.chat.mcp_token import conversation_of
from src.services.chat.reply_service import ChatReplyService
from src.services.feature_flag_service import FeatureFlagService
from src.services.file_content_service import APP_ROOT
from tests.test_chat_tools import catalog_model
from tests.test_feature_flags import FakeBackend

CONVERSATION = "11111111-2222-3333-4444-555555555555"
AGENT = "duck-chat-11111111"
OTHER_CONVERSATION = "99999999-2222-3333-4444-555555555555"
OTHER_AGENT = "duck-chat-99999999"
DEVELOPER_AGENTS = ("leader", "py-agent", "backend", "frontend", "extension")
STEP = "chat.reply"
# the session the fake Claude writes
SESSION = "ffffffff-ffff-ffff-ffff-ffffffffffff"
ONE_MINUTE = 60
PROMPT_ARGUMENTS = 13
TWO_PROMPTS = 2


class FakeHerdr:
    """Stands in for the `herdr` command: keeps the agents, answers each command, records them."""

    def __init__(self):
        self.calls: list[list[str]] = []
        self.agents = {
            name: {"status": "idle", "tab": f"w1:t{index}", "pane": f"w1:p{index}"}
            for index, name in enumerate(DEVELOPER_AGENTS)
        }
        self.tab_count = 100
        self.screen = "screen text"
        # the text of the last message Claude writes to its transcript; None = it writes nothing
        self.reply = "the answer"
        self.claude_home = Path()  # where the fake Claude keeps its transcripts
        self.cwds: dict[str, Path] = {}  # pane or agent name -> the folder Claude works in
        self.prompt_result = "idle"  # idle | done | blocked | timeout | stalled
        self.down = False
        self.start_fails = False
        self.has_workspace = True  # a Herdr server just started has none until one is created
        self.prefixes: list[list[str]] = []  # what came before `herdr` in each command
        self.hold_prompt: asyncio.Event | None = None
        self.panes: dict[str, str] = {}  # pane -> its tab, while the agent is being started
        self.polls: dict[str, int] = {}  # pane -> how many times it was asked about
        self.not_detected_polls = 2  # herdr does not know Claude in a new pane for a moment
        # the screen a new agent shows until its trust question is answered (None: none is asked)
        self.start_screen: str | None = None
        self.trust_keys: list[str] = []
        self.silent_commands: list[
            tuple[str, str]
        ] = []  # commands that print nothing, for the test

    def agent_names(self) -> list[str]:
        return [call[2] for call in self.calls if call[:2] == ["agent", "prompt"]]

    def commands(self, *words: str) -> list[list[str]]:
        return [call for call in self.calls if call[: len(words)] == list(words)]

    async def create_subprocess_exec(self, *command, **_options):
        if self.down:
            raise FileNotFoundError("herdr")

        herdr_at = command.index("herdr")
        self.prefixes.append(list(command[:herdr_at]))
        args = list(command[herdr_at + 1 :])
        if args[:1] == ["--machine"]:
            args = args[2:]
        self.calls.append(args)
        if tuple(args[:2]) in self.silent_commands:
            return FakeProcess(self, args, silent=True)

        return FakeProcess(self, args)

    def handle(self, args: list[str]) -> tuple[int, str, str]:
        """(exit code, stdout, stderr)"""
        match args[:2]:
            case ["agent", "list"]:
                agents = [
                    {"name": name, "agent_status": agent["status"], "tab_id": agent["tab"]}
                    for name, agent in self.agents.items()
                ]
                return self.ok({"agents": agents})
            case ["agent", "get"]:
                return self.get(args[2])
            case ["workspace", "create"]:
                self.has_workspace = True
                return self.ok({"workspace": {"workspace_id": "w9"}})
            case ["tab", "create"]:
                if not self.has_workspace:
                    return self.fail("workspace_not_found", "no active workspace")

                self.tab_count += 1
                pane = f"w1:p{self.tab_count}"
                self.panes[pane] = f"w1:t{self.tab_count}"
                self.cwds[pane] = Path(args[args.index("--cwd") + 1])
                return self.ok(
                    {
                        "tab": {"tab_id": f"w1:t{self.tab_count}"},
                        "root_pane": {"pane_id": pane},
                    }
                )
            case ["pane", "send-keys"]:
                # on the trust question Down selects "Yes" and Enter confirms it
                self.trust_keys.append(args[3])
                if self.trust_keys[-2:] == ["down", "enter"]:
                    for agent in self.agents.values():
                        if agent["pane"] == args[2] and agent["status"] == "blocked":
                            agent["status"] = "idle"
                return 0, "", ""
            case ["pane", "run"] | ["pane", "send-text"]:
                # the real herdr prints nothing at all for these
                return 0, "", ""
            case ["agent", "wait"]:
                return self.wait(args[2])
            case ["agent", "rename"]:
                if self.start_fails:
                    return self.fail("agent_not_ready", "blocked while starting")

                pane, name = args[2], args[3]
                status = "blocked" if self.start_screen else "idle"
                self.agents[name] = {"status": status, "tab": self.panes[pane], "pane": pane}
                self.cwds[name] = self.cwds[pane]
                return self.ok({"agent": {"name": name, "pane_id": pane}, "type": "agent_info"})
            case ["agent", "prompt"]:
                return self.prompt(args)
            case ["agent", "read"]:
                if self.start_screen and self.agents[args[2]]["status"] == "blocked":
                    return 0, self.start_screen, ""

                return 0, self.screen, ""
            case ["agent", "send-keys"]:
                return self.ok({"type": "ok"})
            case ["tab", "close"]:
                for name, agent in list(self.agents.items()):
                    if agent["tab"] == args[2]:
                        del self.agents[name]
                return self.ok({"type": "ok"})

        return self.fail("unknown_command", " ".join(args))

    def get(self, name: str) -> tuple[int, str, str]:
        agent = self.agents.get(name)
        if agent is None:
            return self.fail("agent_not_found", f"agent target {name} not found")

        return self.ok(
            {
                "agent": {
                    "name": name,
                    "agent_status": agent["status"],
                    "tab_id": agent["tab"],
                    "pane_id": agent["pane"],
                }
            }
        )

    def wait(self, target: str) -> tuple[int, str, str]:
        if self.start_fails:
            return self.fail("timeout", "not detected")

        # a pane is an agent once herdr has seen Claude in it: asked too early, it is not found
        if target in self.panes:
            self.polls[target] = self.polls.get(target, 0) + 1
            if self.polls[target] <= self.not_detected_polls:
                return self.fail("agent_not_found", f"agent target {target} not found")

            return self.ok(
                {"agent": {"agent_status": "idle", "pane_id": target}, "type": "agent_info"}
            )

        # a blocked agent that was answered goes on and ends idle
        if target in self.agents:
            self.agents[target]["status"] = "idle"
            self.claude_answers(target)

        return self.ok({"agent": {"name": target, "agent_status": "idle"}, "type": "agent_info"})

    def prompt(self, args: list[str]) -> tuple[int, str, str]:
        name = args[2]
        agent = self.agents[name]
        if agent["status"] == "blocked":
            return self.fail("agent_blocked", "waiting at a question")

        if self.prompt_result == "stalled":
            return self.fail("agent_prompt_stalled", "no activity")

        if self.prompt_result == "timeout":
            agent["status"] = "working"
            return self.fail("timeout", "timed out")

        self.claude_answers(name)

        agent["status"] = self.prompt_result
        return self.ok(
            {
                "agent": {"name": name, "agent_status": self.prompt_result},
                "type": "agent_info",
            }
        )

    def claude_answers(self, name: str) -> None:
        """Claude writes its last message, as a line of its transcript for the conversation."""
        if self.reply is None:
            return

        folder = self.claude_home / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(self.cwds[name]))
        folder.mkdir(parents=True, exist_ok=True)
        line = {
            "type": "assistant",
            "cwd": str(self.cwds[name]),
            "message": {
                "id": f"msg-{uuid.uuid4().hex}",
                "content": [{"type": "text", "text": self.reply}],
            },
        }
        # files written within the same instant are told apart by name: this one sorts late
        with (folder / f"{SESSION}.jsonl").open("a") as transcript:
            transcript.write(json.dumps(line) + "\n")

    @staticmethod
    def ok(result: dict) -> tuple[int, str, str]:
        return 0, json.dumps({"id": "cli", "result": result}), ""

    @staticmethod
    def fail(code: str, message: str) -> tuple[int, str, str]:
        return 1, "", json.dumps({"error": {"code": code, "message": message}})


class FakeProcess:
    def __init__(self, herdr: FakeHerdr, args: list[str], silent: bool = False):
        self._herdr = herdr
        self._args = args
        self._silent = silent
        self.returncode = 0

    async def communicate(self):
        is_prompt = self._args[:2] == ["agent", "prompt"]
        if is_prompt and self._herdr.hold_prompt is not None:
            await self._herdr.hold_prompt.wait()

        if self._silent:
            return b"", b""

        self.returncode, stdout, stderr = self._herdr.handle(self._args)
        return stdout.encode(), stderr.encode()

    def kill(self):
        pass


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def herdr(monkeypatch, tmp_path):
    # an answer that is missing is looked for again with no pause
    monkeypatch.setattr(herdr_chat_service, "_REPLY_RETRY_SECONDS", 0)
    fake = FakeHerdr()
    # the transcripts of the fake Claude, where the service looks for them
    fake.claude_home = tmp_path / "claude"
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(fake.claude_home))
    monkeypatch.setattr(herdr_client.asyncio, "create_subprocess_exec", fake.create_subprocess_exec)
    monkeypatch.setattr(herdr_client, "_START_POLL_SECONDS", 0)
    return fake


def make_service(tmp_path, clock=None, files=None, **settings) -> HerdrChatService:
    settings = Settings(
        herdr_work_dir=str(tmp_path / "work"),
        herdr_mcp_secret="test-secret",
        **{"herdr_claude_home": str(tmp_path / "claude"), **settings},
    )
    return HerdrChatService(settings, clock=clock or Clock(), files=files)


class Events:
    def __init__(self):
        self.items: list[tuple[str, dict]] = []

    def __call__(self, type_, **fields):
        self.items.append((type_, fields))

    def types(self) -> list[str]:
        return [type_ for type_, _ in self.items]

    def of(self, type_) -> list[dict]:
        return [fields for kind, fields in self.items if kind == type_]


def answer(
    service,
    text="hello",
    conversation=CONVERSATION,
    alias="sonnet",
    history=None,
    attachments=None,
):
    events = Events()
    run = ActiveRun(built=BuiltTools(), step_id=STEP, system_prompt="You are Duck.")
    result = asyncio.run(
        service.answer(
            conversation,
            text,
            alias,
            events,
            STEP,
            run,
            history=history,
            attachments=attachments,
        )
    )
    return result, events


def test_a_new_conversation_starts_one_agent_and_reads_the_reply_from_the_transcript(
    herdr, tmp_path
):
    service = make_service(tmp_path)

    text, events = answer(service)

    assert text == "the answer"
    assert events.types() == [EventType.TOOL_CALL, EventType.TOOL_RESULT]
    assert events.items[0][1]["tool"] == "claude_agent"
    tab = herdr.commands("tab", "create")[0]
    assert tab[tab.index("--cwd") + 1] == str(tmp_path / "work" / CONVERSATION)
    assert tab[tab.index("--label") + 1] == AGENT
    # Claude is started with the model alias, then named
    command = herdr.commands("pane", "run")[0][3]
    assert "claude --model sonnet " in command
    # Claude gets only the tools of the chat, and they need no question
    assert "--strict-mcp-config" in command
    assert f"--mcp-config {tmp_path / 'work' / CONVERSATION / '.mcp.json'} " in command
    assert "--allowedTools mcp__duck" in command
    # "Claude in Chrome" is off: the browser is the user's, through the Duck extension
    assert "--no-chrome" in command
    # the options that cut the tokens of a turn: for this Claude only
    assert command.startswith("ENABLE_TOOL_SEARCH=false ")
    assert "ENABLE_TOOL_SEARCH=false " in command
    assert "FILE_MENTIONS=1 claude --model sonnet " in command
    assert command.endswith(
        "--tools Read --no-chrome --disable-slash-commands --exclude-dynamic-system-prompt-sections"
    )
    assert herdr.commands("agent", "rename")[0][3] == AGENT
    assert herdr.agent_names() == [AGENT]


def test_the_machine_is_added_only_when_it_is_set(herdr, tmp_path, monkeypatch):
    seen = []
    real = herdr.create_subprocess_exec

    async def spy(*command, **options):
        seen.append(list(command))
        return await real(*command, **options)

    monkeypatch.setattr(herdr_client.asyncio, "create_subprocess_exec", spy)

    answer(make_service(tmp_path))
    assert seen
    assert all("--machine" not in command for command in seen)

    seen.clear()
    answer(make_service(tmp_path, herdr_machine="server"), conversation=OTHER_CONVERSATION)
    assert all(command[:3] == ["herdr", "--machine", "server"] for command in seen)


def test_the_second_message_reuses_the_agent(herdr, tmp_path):
    service = make_service(tmp_path)

    answer(service, "first")
    answer(service, "second")

    assert len(herdr.commands("tab", "create")) == 1
    assert len(herdr.commands("agent", "prompt")) == TWO_PROMPTS


def test_the_user_text_is_one_argument_and_never_a_shell_string(herdr, tmp_path):
    answer(make_service(tmp_path), "hello; rm -rf / $(whoami)")

    prompt = herdr.commands("agent", "prompt")[0]
    assert "hello; rm -rf / $(whoami)" in prompt[3]
    assert len(prompt) == PROMPT_ARGUMENTS


def test_the_screen_is_never_the_answer(herdr, tmp_path):
    herdr.reply = None
    herdr.screen = "banner\nWork only inside /data/herdr/work/abc\nhalf an answer\n"

    text, events = answer(make_service(tmp_path))

    assert "could not be read" in text
    assert "/data/herdr" not in text
    assert "half an answer" not in text
    assert events.items[-1][1]["ok"] is False


def transcript_line(message_id, block, stop_reason) -> str:
    """One line of a transcript as Claude Code writes it: one block of a message."""
    message = {
        "id": message_id,
        "stop_reason": stop_reason,
        "content": [block],
    }
    return json.dumps({"type": "assistant", "message": message}) + "\n"


THINKING = {"type": "thinking", "thinking": "hm"}
BEFORE_THE_TOOL = {"type": "text", "text": "Let me look."}
TOOL_CALL = {"type": "tool_use", "id": "t1", "name": "Read", "input": {}}
THE_ANSWER = {"type": "text", "text": "the late answer"}


@pytest.mark.parametrize(
    "written_first",
    [
        [],
        [("m2", THINKING, "end_turn")],
        [("m1", BEFORE_THE_TOOL, "tool_use"), ("m1", TOOL_CALL, "tool_use")],
        [("m1", BEFORE_THE_TOOL, "tool_use")],
    ],
)
def test_an_answer_written_after_claude_is_done_is_waited_for(
    herdr, tmp_path, monkeypatch, written_first
):
    herdr.reply = None
    path = transcript_dir(tmp_path) / "session.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.touch()
    if written_first:
        claude_writes(herdr, path, *[transcript_line(*line).strip() for line in written_first])
    read_since = ClaudeTranscript.read_since
    reads = []

    def read_then_flush(transcript, marks):
        turn = read_since(transcript, marks)
        reads.append(turn.text)
        if len(reads) == TWO_PROMPTS:
            with path.open("a") as file:
                file.write(transcript_line("m2", THE_ANSWER, "end_turn"))

        return turn

    monkeypatch.setattr(ClaudeTranscript, "read_since", read_then_flush)

    text, _ = answer(make_service(tmp_path))

    assert text == "the late answer"
    assert reads[:TWO_PROMPTS] == ["", ""]


def test_a_blocked_agent_is_closed_and_nothing_is_typed_into_it(herdr, tmp_path):
    service = make_service(tmp_path)
    herdr.prompt_result = "blocked"
    herdr.reply = None
    herdr.screen = "Do you want to read /etc/passwd? 1. Yes 2. No"

    text, events = answer(service, "do it")

    assert "send your message again" in text
    assert events.types() == [EventType.TOOL_CALL, EventType.TOOL_RESULT]
    assert "/etc/passwd" not in text
    assert AGENT not in herdr.agents

    herdr.prompt_result = "idle"
    herdr.reply = "after the question"
    text, _ = answer(service, "1")

    assert text == "after the question"
    assert herdr.commands("pane", "send-text") == []
    assert herdr.commands("pane", "send-keys") == []


def test_an_agent_left_at_a_question_is_started_again(herdr, tmp_path):
    service = make_service(tmp_path)
    answer(service)
    herdr.agents[AGENT]["status"] = "blocked"

    text, _ = answer(service, "1")

    assert text == "the answer"
    assert len(herdr.commands("tab", "close")) == 1
    assert len(herdr.commands("pane", "run")) == TWO_PROMPTS
    assert herdr.commands("pane", "send-text") == []
    assert herdr.commands("pane", "send-keys") == []


def test_a_timeout_says_it_is_still_working_and_keeps_the_agent(herdr, tmp_path):
    herdr.prompt_result = "timeout"

    text, events = answer(make_service(tmp_path))

    assert "still working" in text
    assert events.items[-1][0] == EventType.TOOL_RESULT
    assert events.items[-1][1]["ok"] is False
    assert herdr.commands("tab", "close") == []
    assert AGENT in herdr.agents


def test_a_second_message_while_the_agent_works_is_refused(herdr, tmp_path):
    service = make_service(tmp_path)
    answer(service)
    herdr.agents[AGENT]["status"] = "working"

    text, events = answer(service, "again")

    assert "still working on your previous message" in text
    assert events.items == []
    assert len(herdr.commands("agent", "prompt")) == 1


def test_over_the_cap_the_message_falls_back(herdr, tmp_path):
    herdr.agents[OTHER_AGENT] = {"status": "working", "tab": "w1:t7", "pane": "w1:p7"}

    with pytest.raises(HerdrFallback):
        answer(make_service(tmp_path, herdr_max_agents=1))

    assert herdr.commands("tab", "create") == []


@pytest.mark.usefixtures("herdr")
def test_the_cap_does_not_count_the_agents_of_the_developer(tmp_path):
    text, _ = answer(make_service(tmp_path, herdr_max_agents=1))

    assert text == "the answer"


def test_herdr_down_falls_back(herdr, tmp_path):
    herdr.down = True

    with pytest.raises(HerdrFallback):
        answer(make_service(tmp_path))


def test_a_stalled_prompt_falls_back(herdr, tmp_path):
    herdr.prompt_result = "stalled"

    with pytest.raises(HerdrFallback):
        answer(make_service(tmp_path))


def test_an_agent_that_does_not_start_falls_back_and_leaves_no_tab(herdr, tmp_path):
    herdr.start_fails = True

    with pytest.raises(HerdrFallback):
        answer(make_service(tmp_path))

    assert len(herdr.commands("tab", "close")) == 1


@pytest.mark.parametrize("conversation", ["../../etc", "a/b", "a b", ""])
def test_a_conversation_id_that_is_not_plain_falls_back(herdr, tmp_path, conversation):
    with pytest.raises(HerdrFallback):
        answer(make_service(tmp_path), conversation=conversation)

    assert herdr.calls == []


def test_only_chat_agents_can_be_interrupted_or_closed(herdr):
    client = HerdrClient(Settings())

    for name in DEVELOPER_AGENTS:
        with pytest.raises(ValueError, match="not a"):
            asyncio.run(client.interrupt(name))
        with pytest.raises(ValueError, match="not a"):
            asyncio.run(client.close(name))
        with pytest.raises(ValueError, match="not a"):
            asyncio.run(client.send(name, "x", 1))

    assert herdr.calls == []


def test_a_model_alias_that_is_not_a_plain_word_is_refused(herdr, tmp_path):
    client = HerdrClient(Settings())

    with pytest.raises(ValueError, match="not a"):
        asyncio.run(client.ensure_agent(AGENT, tmp_path, "sonnet; rm -rf /"))

    assert herdr.calls == []


def test_cancel_interrupts_only_the_agent_of_the_conversation(herdr, tmp_path):
    service = make_service(tmp_path)

    async def scenario():
        # the prompt never returns: Claude is working when the user cancels
        herdr.hold_prompt = asyncio.Event()
        task = asyncio.create_task(
            service.answer(
                CONVERSATION,
                "hello",
                "sonnet",
                Events(),
                STEP,
                ActiveRun(built=BuiltTools(), step_id=STEP, system_prompt=""),
            )
        )
        while not herdr.commands("agent", "prompt") and not task.done():
            await asyncio.sleep(0.01)

        assert not task.done(), "the run ended before the prompt was sent"
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(scenario())

    assert herdr.commands("agent", "send-keys") == [["agent", "send-keys", AGENT, "esc"]]


def test_idle_agents_are_closed_and_nothing_else(herdr, tmp_path):
    clock = Clock()
    service = make_service(tmp_path, clock, herdr_idle_minutes=30)
    answer(service)
    clock.now += 10 * ONE_MINUTE
    answer(service, conversation=OTHER_CONVERSATION)

    # the first agent is idle for 31 minutes, the second for 21
    clock.now += 21 * ONE_MINUTE
    asyncio.run(service.close_idle_agents())

    assert AGENT not in herdr.agents
    assert OTHER_AGENT in herdr.agents
    assert all(name in herdr.agents for name in DEVELOPER_AGENTS)
    assert len(herdr.commands("tab", "close")) == 1


def test_an_agent_from_before_a_restart_is_closed_once_it_has_been_idle_long_enough(
    herdr, tmp_path
):
    clock = Clock()
    herdr.agents[OTHER_AGENT] = {"status": "idle", "tab": "w1:t7", "pane": "w1:p7"}
    service = make_service(tmp_path, clock, herdr_idle_minutes=30)

    asyncio.run(service.close_idle_agents())
    assert OTHER_AGENT in herdr.agents

    clock.now += 31 * ONE_MINUTE
    asyncio.run(service.close_idle_agents())
    assert OTHER_AGENT not in herdr.agents


def test_commands_that_print_nothing_are_accepted_and_no_other_command_is(herdr, tmp_path):
    # pane run, pane send-text and pane send-keys print nothing in the real herdr
    text, _ = answer(make_service(tmp_path))
    assert text == "the answer"

    # any other command with an empty output is a bad output, not a success
    herdr.silent_commands = [("agent", "get")]
    with pytest.raises(HerdrError, match="bad_output"):
        asyncio.run(HerdrClient(Settings()).status(AGENT))


def test_the_start_waits_until_herdr_has_seen_claude_in_the_pane(herdr, tmp_path):
    herdr.not_detected_polls = 3

    text, _ = answer(make_service(tmp_path))

    assert text == "the answer"
    assert len(herdr.commands("agent", "wait")) == herdr.not_detected_polls + 1
    assert len(herdr.commands("agent", "rename")) == 1


def test_the_start_gives_up_when_claude_is_never_seen(herdr, tmp_path, monkeypatch):
    herdr.not_detected_polls = 10**6
    monkeypatch.setattr(herdr_client, "_START_TIMEOUT_MS", 50)
    monkeypatch.setattr(herdr_client, "_START_POLL_SECONDS", 0.01)

    with pytest.raises(HerdrFallback):
        answer(make_service(tmp_path))

    assert len(herdr.commands("tab", "close")) == 1


AVAILABLE_FOR_SECONDS = 30


class LogRecorder:
    def __init__(self):
        self.warnings = []
        self.infos = []

    def warning(self, event, **_fields):
        self.warnings.append(event)

    def info(self, event, **_fields):
        self.infos.append(event)


def is_available(service) -> bool:
    return asyncio.run(service.is_available())


def test_herdr_is_available_when_it_answers(herdr, tmp_path):
    assert is_available(make_service(tmp_path)) is True
    assert herdr.calls == [["agent", "list"]]


def test_herdr_is_not_available_when_it_cannot_be_run(herdr, tmp_path):
    herdr.down = True

    assert is_available(make_service(tmp_path)) is False


def test_herdr_is_not_available_when_it_prints_something_that_is_not_json(herdr, tmp_path):
    herdr.silent_commands = [("agent", "list")]

    assert is_available(make_service(tmp_path)) is False


def test_the_check_is_kept_for_thirty_seconds(herdr, tmp_path):
    clock = Clock()
    service = make_service(tmp_path, clock)
    assert is_available(service) is True

    herdr.down = True
    clock.now += AVAILABLE_FOR_SECONDS - 1
    assert is_available(service) is True
    assert len(herdr.commands("agent", "list")) == 1

    clock.now += 2
    assert is_available(service) is False


def test_a_change_of_state_is_logged_once_not_for_each_check(herdr, tmp_path, monkeypatch):
    log = LogRecorder()
    monkeypatch.setattr(herdr_chat_service, "logger", log)
    clock = Clock()
    service = make_service(tmp_path, clock)
    herdr.down = True

    for _ in range(3):
        is_available(service)
        clock.now += AVAILABLE_FOR_SECONDS + 1

    assert log.warnings == ["herdr_unavailable"]

    herdr.down = False
    is_available(service)
    clock.now += AVAILABLE_FOR_SECONDS + 1
    is_available(service)

    assert log.infos == ["herdr_available"]
    assert log.warnings == ["herdr_unavailable"]


def test_a_fallback_has_a_short_reason_and_the_detail_stays_in_the_log(herdr, tmp_path):
    herdr.down = True

    with pytest.raises(HerdrFallback) as raised:
        answer(make_service(tmp_path))

    assert raised.value.reason == "it could not be reached"
    assert "herdr" in str(raised.value)
    assert str(raised.value) != raised.value.reason


def test_the_reasons_of_the_other_fallbacks(herdr, tmp_path):
    herdr.agents[OTHER_AGENT] = {"status": "working", "tab": "w1:t7", "pane": "w1:p7"}
    with pytest.raises(HerdrFallback) as capped:
        answer(make_service(tmp_path, herdr_max_agents=1))
    assert capped.value.reason == "all the Claude agents are in use"

    herdr.agents.pop(OTHER_AGENT)
    herdr.prompt_result = "stalled"
    with pytest.raises(HerdrFallback) as stalled:
        answer(make_service(tmp_path))
    assert stalled.value.reason == "it did not take the message"

    with pytest.raises(HerdrFallback) as not_plain:
        answer(make_service(tmp_path), conversation="a/b")
    assert not_plain.value.reason == "this conversation has no usable id"


def test_the_claude_models_are_still_listed_when_the_cap_is_reached(herdr, tmp_path):
    herdr.agents[OTHER_AGENT] = {"status": "idle", "tab": "w1:t7", "pane": "w1:p7"}
    service = make_service(tmp_path, herdr_max_agents=1)
    flags = FeatureFlagService(Settings(), backend=FakeBackend({"herdr_chat": True}))

    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(True)])

    models = asyncio.run(ChatReplyService(LLM(), flags=flags, herdr=service).models())["models"]

    assert {model.id for model in CLAUDE_AGENT_MODELS} <= {model["id"] for model in models}


def prompts(herdr) -> list[str]:
    return [call[3] for call in herdr.commands("agent", "prompt")]


EARLIER_TURNS = [
    {"role": "user", "content": "what is a thread?"},
    {"role": "assistant", "content": "A thread is a path of execution."},
]


def test_a_new_model_closes_the_agent_and_starts_a_new_one_in_the_same_folder(herdr, tmp_path):
    service = make_service(tmp_path)
    answer(service, alias="sonnet")

    answer(service, alias="opus", history=EARLIER_TURNS)

    assert len(herdr.commands("tab", "close")) == 1
    creates = herdr.commands("tab", "create")
    assert len(creates) == 2  # noqa: PLR2004
    assert creates[0][creates[0].index("--cwd") + 1] == creates[1][creates[1].index("--cwd") + 1]
    models = [
        re.search(r"claude --model \w+", call[3]).group(0) for call in herdr.commands("pane", "run")
    ]
    assert models == [
        "claude --model sonnet",
        "claude --model opus",
    ]
    assert AGENT in herdr.agents


def test_the_model_is_never_changed_with_a_model_command(herdr, tmp_path):
    # /model would save the model as the default of the developer's own Claude
    service = make_service(tmp_path)
    answer(service, alias="sonnet")
    answer(service, alias="opus")
    answer(service, alias="haiku")

    assert herdr.commands("pane", "send-text") == []
    assert not any("/model" in " ".join(call) for call in herdr.calls)


def test_the_same_model_again_keeps_the_session_and_gives_no_recap(herdr, tmp_path):
    service = make_service(tmp_path)

    answer(service, alias="sonnet")
    answer(service, alias="sonnet", history=EARLIER_TURNS)

    assert len(herdr.commands("tab", "create")) == 1
    assert herdr.commands("tab", "close") == []
    assert all("The conversation so far" not in prompt for prompt in prompts(herdr))


def test_the_first_message_of_a_conversation_has_no_recap(herdr, tmp_path):
    answer(make_service(tmp_path), history=[])

    assert "The conversation so far" not in prompts(herdr)[0]


def test_a_new_session_gets_the_last_turns_as_a_recap(herdr, tmp_path):
    service = make_service(tmp_path)
    long_turn = {"role": "assistant", "content": "x" * 5000}
    history = [{"role": "user", "content": f"question {n}"} for n in range(10)] + [long_turn]

    answer(service, "the new question", history=history)

    prompt = prompts(herdr)[0]
    assert "The conversation so far" in prompt
    assert "User: question 9" in prompt
    assert "question 3" not in prompt  # only the last six turns
    assert "x" * 600 in prompt
    assert "x" * 601 not in prompt
    assert prompt.index("The conversation so far") < prompt.index("the new question")


def test_a_session_after_an_idle_close_is_resumed_with_no_recap(herdr, tmp_path):
    clock = Clock()
    service = make_service(tmp_path, clock, herdr_idle_minutes=30)
    answer(service)
    clock.now += 31 * ONE_MINUTE
    asyncio.run(service.close_idle_agents())
    assert AGENT not in herdr.agents

    answer(service, history=EARLIER_TURNS)

    assert f"--resume {SESSION}" in commands_run(herdr)[1]
    assert "what is a thread?" not in prompts(herdr)[1]


def test_an_agent_of_an_unknown_model_after_a_restart_is_started_again(herdr, tmp_path):
    answer(make_service(tmp_path), alias="sonnet")

    # a new service does not know which model the running session has
    answer(make_service(tmp_path), alias="sonnet", history=EARLIER_TURNS)

    assert len(herdr.commands("tab", "create")) == 2  # noqa: PLR2004


def test_a_message_that_looks_like_a_command_is_not_one(herdr, tmp_path):
    answer(make_service(tmp_path), "/model opus")

    prompt = prompts(herdr)[0]
    assert prompt.startswith("You are answering a message from a user")
    assert "/model opus" in prompt


def test_the_prompt_tells_claude_to_stay_in_its_folder(herdr, tmp_path):
    answer(make_service(tmp_path))

    work_dir = tmp_path / "work" / CONVERSATION
    assert f"Work only inside {work_dir}" in prompts(herdr)[0]
    assert "reply" not in prompts(herdr)[0].lower().replace("your final message", "")


def test_the_default_work_folder_is_outside_the_repo_and_for_the_owner_only(
    herdr, tmp_path, monkeypatch
):
    monkeypatch.setenv("HOME", str(tmp_path))
    service = HerdrChatService(Settings(herdr_mcp_secret="test-secret"), clock=Clock())
    assert Settings().herdr_work_dir == "~/duck-herdr-work"

    answer(service)

    work_root = tmp_path / "duck-herdr-work"
    assert not Path(herdr.commands("tab", "create")[0][4]).is_relative_to(APP_ROOT.parent)
    for folder in (work_root, work_root / CONVERSATION):
        assert stat.S_IMODE(folder.stat().st_mode) == 0o700  # noqa: PLR2004


@pytest.mark.parametrize(
    "work_dir",
    [
        str(APP_ROOT / "tmp" / "herdr-work"),
        str(APP_ROOT),
        str(APP_ROOT.parent / "somewhere"),
        str(APP_ROOT.parent),
        str(APP_ROOT.parent.parent),
        "relative/folder",
        "tmp/herdr-work",
    ],
)
def test_a_work_folder_in_or_around_the_repo_is_refused(herdr, work_dir):
    service = HerdrChatService(Settings(herdr_work_dir=work_dir), clock=Clock())

    with pytest.raises(HerdrFallback) as refused:
        answer(service)

    assert refused.value.reason == "the Claude agents are not set up safely"
    assert herdr.calls == []
    assert is_available(service) is False


@pytest.mark.usefixtures("herdr")
def test_nothing_is_created_for_a_refused_work_folder():
    folder = APP_ROOT / "tmp" / "herdr-guard-test"
    service = HerdrChatService(Settings(herdr_work_dir=str(folder)), clock=Clock())

    with pytest.raises(HerdrFallback):
        answer(service)

    assert not folder.exists()


def test_the_recap_says_that_earlier_messages_had_files_without_naming_them(herdr, tmp_path):
    history = [
        {"role": "user", "content": "read it", "attachments": [{"file_name": "secret-plan.pdf"}]},
        {"role": "assistant", "content": "done"},
    ]

    answer(make_service(tmp_path), history=history)

    prompt = prompts(herdr)[0]
    assert "(Earlier messages had attachments that you cannot see.)" in prompt
    assert "secret-plan" not in prompt


def test_the_recap_has_no_line_about_files_when_there_were_none(herdr, tmp_path):
    answer(make_service(tmp_path), history=EARLIER_TURNS)

    assert "attachments" not in prompts(herdr)[0]


def test_an_old_file_outside_the_last_turns_is_still_mentioned(herdr, tmp_path):
    old_file = {"role": "user", "content": "read it", "attachments": [{"file_name": "a.txt"}]}
    history = [old_file] + [{"role": "user", "content": f"q{n}"} for n in range(10)]

    answer(make_service(tmp_path), history=history)

    prompt = prompts(herdr)[0]
    assert "read it" not in prompt  # not among the last six turns
    assert "Earlier messages had attachments" in prompt


# --- the trust question of a new folder ---

TRUST_SCREEN = """
 Accessing workspace:

 /somewhere/work/folder

 Quick safety check: Is this a project you created or one you trust? (Like your own code)

 > No, exit
   Yes, I trust this folder

 enter to confirm · esc to cancel
"""

# the wording of Claude Code 2.1.358
NEW_TRUST_SCREEN = """
 Trust this folder?
 /somewhere/work/folder
 Files here can run code without asking. Learn more: https://code.claude.com/docs/en/permissions
 ❯ No, exit
   Yes, I trust this folder
 enter to confirm · esc to cancel
"""


def test_the_newer_wording_of_the_trust_question_is_accepted_too(herdr, tmp_path):
    herdr.start_screen = NEW_TRUST_SCREEN
    service = make_service(tmp_path)

    text, events = answer(service)

    assert text == "the answer"
    assert herdr.trust_keys == ["down", "enter"]
    assert EventType.QUESTION not in events.types()


def test_the_trust_question_of_a_new_folder_is_accepted_and_the_reply_arrives(herdr, tmp_path):
    herdr.start_screen = TRUST_SCREEN
    service = make_service(tmp_path)

    text, events = answer(service)

    assert text == "the answer"
    assert herdr.trust_keys == ["down", "enter"]
    assert EventType.QUESTION not in events.types()


def test_another_blocked_screen_is_not_answered(herdr, tmp_path):
    herdr.start_screen = "Do you want to allow this tool? (y/n)"
    service = make_service(tmp_path)

    text, events = answer(service)

    assert herdr.trust_keys == []
    assert "send your message again" in text
    assert EventType.QUESTION not in events.types()
    assert AGENT not in herdr.agents


def test_a_folder_that_was_not_made_now_is_not_answered(herdr, tmp_path):
    herdr.start_screen = TRUST_SCREEN
    (tmp_path / "work" / CONVERSATION).mkdir(parents=True)
    service = make_service(tmp_path)

    answer(service)

    assert herdr.trust_keys == []


# --- the files that tell Claude who it is and how to reach the tools ---


def answer_with_prompt(service, system_prompt, conversation=CONVERSATION):
    run = ActiveRun(built=BuiltTools(), step_id=STEP, system_prompt=system_prompt)
    asyncio.run(service.answer(conversation, "hello", "sonnet", Events(), STEP, run))


def test_the_persona_and_the_tool_settings_are_files_in_the_work_folder(herdr, tmp_path):
    service = make_service(tmp_path)

    answer_with_prompt(service, "You are Duck. Call me Captain.")

    work_dir = tmp_path / "work" / CONVERSATION
    claude_md = (work_dir / "CLAUDE.md").read_text()
    assert claude_md.startswith("You are Duck. Call me Captain.")
    assert "mcp__duck__ask_user" in claude_md
    assert "mcp__duck__browser_*" in claude_md
    assert "Never use any other browser tool" in claude_md
    mcp = json.loads((work_dir / ".mcp.json").read_text())["mcpServers"]["duck"]
    assert mcp["type"] == "http"
    assert mcp["url"] == "http://localhost:8002/mcp"
    token = mcp["headers"]["Authorization"].removeprefix("Bearer ")
    assert conversation_of("test-secret", token) == CONVERSATION
    for name in ("CLAUDE.md", ".mcp.json"):
        assert stat.S_IMODE((work_dir / name).stat().st_mode) == 0o600  # noqa: PLR2004


def test_the_persona_is_written_again_for_each_message_and_the_token_stays(herdr, tmp_path):
    service = make_service(tmp_path)
    work_dir = tmp_path / "work" / CONVERSATION

    answer_with_prompt(service, "memory: likes tea")
    first_token = (work_dir / ".mcp.json").read_text()
    answer_with_prompt(service, "memory: likes coffee")

    assert (work_dir / "CLAUDE.md").read_text().startswith("memory: likes coffee")
    assert (work_dir / ".mcp.json").read_text() == first_token


def test_the_files_are_not_in_the_reach_of_another_conversation(herdr, tmp_path):
    service = make_service(tmp_path)

    answer_with_prompt(service, "first")
    answer_with_prompt(service, "second", conversation=OTHER_CONVERSATION)

    first = (tmp_path / "work" / CONVERSATION / ".mcp.json").read_text()
    second = (tmp_path / "work" / OTHER_CONVERSATION / ".mcp.json").read_text()
    assert first != second


def test_the_route_is_refused_when_the_secret_is_not_set(herdr, tmp_path):
    service = HerdrChatService(
        Settings(herdr_work_dir=str(tmp_path / "work"), herdr_mcp_secret=""),
        clock=Clock(),
    )

    with pytest.raises(HerdrFallback) as refused:
        answer(service)

    assert refused.value.reason == "the Claude agents are not set up safely"
    assert "HERDR_MCP_SECRET" in str(refused.value)
    assert herdr.commands("tab", "create") == []


def test_the_run_is_registered_while_claude_works_and_removed_after(herdr, tmp_path):
    service = make_service(tmp_path)
    seen = []

    original = herdr.prompt

    def watch(args):
        seen.append(service.active_run(CONVERSATION))
        return original(args)

    herdr.prompt = watch
    answer(service)

    assert seen[0] is not None
    assert service.active_run(CONVERSATION) is None


def test_a_question_to_the_user_ends_the_turn_without_a_reply(herdr, tmp_path):
    service = make_service(tmp_path)
    herdr.reply = None
    run = ActiveRun(built=BuiltTools(), step_id=STEP, system_prompt="")
    run.ended_turn = True
    events = Events()

    text = asyncio.run(service.answer(CONVERSATION, "hello", "sonnet", events, STEP, run))

    assert text == ""
    assert events.types()[-1] == EventType.TOOL_RESULT


# --- the files attached to the new message ---


class FakeFiles:
    """Stands in for FileContentService: the stored files by path, or an error."""

    def __init__(self, files=None, error=None):
        self.files = files or {}
        self.error = error
        self.reads: list[tuple[str, str]] = []

    async def read_bytes(self, file_path, *, bucket=None):
        self.reads.append((file_path, bucket))
        if self.error:
            raise self.error

        return self.files[file_path]


def stored(name, kind="file", path="stored-1"):
    return {
        "id": "a1",
        "file_name": name,
        "content_type": "",
        "kind": kind,
        "bucket": "chat-files",
        "path": path,
    }


def saved_files(tmp_path, conversation=CONVERSATION) -> list[Path]:
    root = tmp_path / "work" / conversation / "attachments"
    return sorted(path for path in root.glob("*/*") if path.is_file())


def prompt_sent(herdr) -> str:
    return herdr.commands("agent", "prompt")[0][3]


def test_a_file_is_downloaded_to_the_work_folder_and_listed_in_the_message(herdr, tmp_path):
    files = FakeFiles({"stored-1": b"x" * 2048})
    service = make_service(tmp_path, files=files)

    text, _ = answer(service, attachments=[stored("notes.txt")])

    assert text == "the answer"
    assert files.reads == [("stored-1", "chat-files")]
    [saved] = saved_files(tmp_path)
    assert saved.name == "notes.txt"
    assert saved.read_bytes() == b"x" * 2048
    assert stat.S_IMODE(saved.stat().st_mode) == 0o600  # noqa: PLR2004
    assert stat.S_IMODE(saved.parent.stat().st_mode) == 0o700  # noqa: PLR2004
    relative = saved.relative_to(tmp_path / "work" / CONVERSATION)
    assert "The user attached these files (read them with your Read tool):" in prompt_sent(herdr)
    assert f"- {relative} (text, 2 KB)" in prompt_sent(herdr)


def test_the_kinds_are_told_and_a_binary_file_is_said_to_be_binary(herdr, tmp_path):
    files = FakeFiles({"1": b"x" * 10, "2": b"x" * 10, "3": b"x" * 10})
    service = make_service(tmp_path, files=files)

    answer(
        service,
        attachments=[
            stored("shot.png", kind="image", path="1"),
            stored("paper.pdf", path="2"),
            stored("report.docx", path="3"),
        ],
    )

    prompt = prompt_sent(herdr)
    assert "shot.png (image, 1 KB)" in prompt
    assert "paper.pdf (PDF, 1 KB)" in prompt
    assert "report.docx (binary file, you cannot read it directly, 1 KB)" in prompt


@pytest.mark.parametrize(
    ("name", "saved_as"),
    [
        ("../../etc/passwd", "passwd"),
        ("/etc/shadow", "shadow"),
        ("..\\..\\windows\\system.ini", "system.ini"),
        ("my report (final).pdf", "my_report__final.pdf"),
        ("tài liệu.docx", "tài_liệu.docx"),
        ("a;rm -rf $HOME.txt", "a_rm_-rf__HOME.txt"),
        ("..", "file"),
        (".hidden", "file.hidden"),
        ("no_extension", "no_extension"),
    ],
)
def test_a_file_name_cannot_leave_the_folder_or_hold_odd_characters(
    herdr, tmp_path, name, saved_as
):
    service = make_service(tmp_path, files=FakeFiles({"stored-1": b"data"}))

    answer(service, attachments=[stored(name)])

    [saved] = saved_files(tmp_path)
    assert saved.name == saved_as
    assert saved.parent.parent == tmp_path / "work" / CONVERSATION / "attachments"
    assert not (tmp_path / "etc").exists()


def test_two_files_with_the_same_name_are_both_kept(herdr, tmp_path):
    files = FakeFiles({"1": b"first", "2": b"second"})
    service = make_service(tmp_path, files=files)

    answer(service, attachments=[stored("a.txt", path="1"), stored("a.txt", path="2")])

    assert [path.name for path in saved_files(tmp_path)] == ["a-2.txt", "a.txt"]
    assert {path.read_bytes() for path in saved_files(tmp_path)} == {b"first", b"second"}


def test_files_over_the_total_limit_fall_back_and_nothing_is_kept(herdr, tmp_path):
    big = b"x" * (600 * 1024)
    files = FakeFiles({"1": big, "2": big})
    service = make_service(tmp_path, files=files, herdr_max_attachment_megabytes=1)

    with pytest.raises(HerdrFallback) as refused:
        answer(service, attachments=[stored("a.bin", path="1"), stored("b.bin", path="2")])

    assert refused.value.reason == "the files are larger than 1 MB"
    assert saved_files(tmp_path) == []
    assert herdr.commands("agent", "prompt") == []
    assert AGENT not in herdr.agents


def test_a_download_that_fails_falls_back_with_a_short_reason(herdr, tmp_path):
    service = make_service(tmp_path, files=FakeFiles(error=OSError("/secret/path is gone")))

    with pytest.raises(HerdrFallback) as refused:
        answer(service, attachments=[stored("a.txt")])

    assert refused.value.reason == "the files could not be downloaded"
    assert "/secret/path" not in refused.value.reason
    assert saved_files(tmp_path) == []


def test_a_message_with_no_file_lists_none(herdr, tmp_path):
    service = make_service(tmp_path, files=FakeFiles())

    answer(service)

    assert "attached these files" not in prompt_sent(herdr)


def test_old_files_in_the_history_do_not_block_the_message(herdr, tmp_path):
    files = FakeFiles()
    service = make_service(tmp_path, files=files)
    history = [{"role": "user", "content": "see this", "attachments": [stored("old.png", "image")]}]

    text, _ = answer(service, history=history)

    assert text == "the answer"
    assert files.reads == []
    assert "attached these files" not in prompt_sent(herdr)


def test_claude_is_told_where_the_files_are_and_that_the_user_sees_only_the_reply(herdr, tmp_path):
    service = make_service(tmp_path, files=FakeFiles())

    answer(service)

    claude_md = (tmp_path / "work" / CONVERSATION / "CLAUDE.md").read_text()
    assert 'folder "attachments"' in claude_md
    assert "sees only your" in claude_md


def test_the_files_of_old_messages_are_removed_and_the_new_ones_kept(herdr, tmp_path):
    service = make_service(tmp_path, files=FakeFiles({"stored-1": b"data"}))
    answer(service, attachments=[stored("old.txt")])
    [old] = saved_files(tmp_path)
    two_days_ago = time.time() - 2 * 24 * 60 * 60
    os.utime(old.parent, (two_days_ago, two_days_ago))
    answer(service, attachments=[stored("new.txt")], conversation=OTHER_CONVERSATION)

    answer(service, text="later")

    assert not old.parent.exists()
    assert [path.name for path in saved_files(tmp_path, OTHER_CONVERSATION)] == ["new.txt"]


def test_a_prompt_that_stalls_once_is_sent_again(herdr, tmp_path):
    service = make_service(tmp_path)
    stalls = [True]
    original = herdr.prompt

    def stall_once(args):
        if stalls:
            stalls.pop()
            return herdr.fail("agent_prompt_stalled", "no activity")

        return original(args)

    herdr.prompt = stall_once

    text, _ = answer(service)

    assert text == "the answer"


# --- the tokens Claude used, from its transcript ---


def transcript_dir(tmp_path, conversation=CONVERSATION) -> Path:
    work_dir = tmp_path / "work" / conversation
    name = re.sub(r"[^A-Za-z0-9]", "-", str(work_dir.resolve()))
    folder = tmp_path / "claude" / "projects" / name
    folder.mkdir(parents=True, exist_ok=True)

    return folder


def assistant_line(message_id, input_tokens=2, created=0, read=0, output=10) -> str:
    return json.dumps(
        {
            "type": "assistant",
            "message": {
                "id": message_id,
                "model": "claude-haiku-5-5",
                "usage": {
                    "input_tokens": input_tokens,
                    "cache_creation_input_tokens": created,
                    "cache_read_input_tokens": read,
                    "output_tokens": output,
                },
            },
        }
    )


def claude_writes(herdr, path, *lines):
    """Claude appends these lines to its transcript while it works on the next prompt."""
    # the real prompt of the fake, whatever number of times Claude is told to write
    original = getattr(herdr, "real_prompt", herdr.prompt)
    herdr.real_prompt = original

    def write(args):
        with path.open("a") as transcript:
            transcript.write("\n".join(lines) + "\n")

        return original(args)

    herdr.prompt = write


def used(service, **options) -> tuple[list[dict], str]:
    """The usage events of one answer, and its text."""
    events: list[dict] = []
    with metered(events.append):
        text, _ = answer(service, **options)

    return events, text


def test_the_tokens_of_one_message_are_input_with_the_cache_and_output(herdr, tmp_path):
    service = make_service(tmp_path)
    claude_writes(
        herdr,
        transcript_dir(tmp_path) / "s1.jsonl",
        assistant_line("m1", input_tokens=2, created=13938, read=23338, output=257),
    )

    events, text = used(service)

    assert text == "the answer"
    assert events == [
        {"input_tokens": 37278, "output_tokens": 257, "total_tokens": 37535},
    ]


def test_a_message_on_several_lines_is_counted_once_with_its_last_line(herdr, tmp_path):
    service = make_service(tmp_path)
    claude_writes(
        herdr,
        transcript_dir(tmp_path) / "s1.jsonl",
        assistant_line("m1", created=100, read=1000, output=5),
        assistant_line("m1", created=100, read=1000, output=80),
        assistant_line("m2", created=10, read=1000, output=20),
    )

    events, _ = used(service)

    assert events == [
        {"input_tokens": 2 + 1100 + 2 + 1010, "output_tokens": 100, "total_tokens": 2214}
    ]


def test_the_second_turn_counts_only_its_own_lines(herdr, tmp_path):
    service = make_service(tmp_path)
    path = transcript_dir(tmp_path) / "s1.jsonl"
    claude_writes(herdr, path, assistant_line("m1", read=1000, output=50))
    first, _ = used(service)
    claude_writes(herdr, path, assistant_line("m2", read=2000, output=70))

    second, _ = used(service, text="again")

    assert first[0]["output_tokens"] == 50
    assert second == [{"input_tokens": 2002, "output_tokens": 70, "total_tokens": 2072}]


def test_a_new_session_after_a_model_change_is_counted_from_its_start(herdr, tmp_path):
    service = make_service(tmp_path)
    folder = transcript_dir(tmp_path)
    claude_writes(herdr, folder / "s1.jsonl", assistant_line("m1", output=50))
    used(service, alias="sonnet")
    claude_writes(herdr, folder / "s2.jsonl", assistant_line("m9", output=7))

    events, _ = used(service, alias="opus")

    assert events[0]["output_tokens"] == 7


def test_lines_that_are_not_valid_are_skipped(herdr, tmp_path):
    service = make_service(tmp_path)
    claude_writes(
        herdr,
        transcript_dir(tmp_path) / "s1.jsonl",
        "{not json",
        '{"type": "assistant", "message": {"id": "x"}}',
        '{"type": "user", "message": {"id": "u", "usage": {"output_tokens": 999}}}',
        "[1, 2]",
        assistant_line("m1", output=33),
    )

    events, _ = used(service)

    assert events[0]["output_tokens"] == 33


def test_a_missing_transcript_is_estimated_and_logged_as_estimated(herdr, tmp_path):
    service = make_service(tmp_path)
    herdr.reply = "r" * 400

    with capture_logs() as logs:
        events, _ = used(service, text="q" * 40)

    claude_md = (tmp_path / "work" / CONVERSATION / "CLAUDE.md").read_text()
    prompt_characters = len(herdr.commands("agent", "prompt")[0][3])
    assert events == [
        {
            "input_tokens": (prompt_characters + len(claude_md)) // 4,
            "output_tokens": 100,
            "total_tokens": (prompt_characters + len(claude_md)) // 4 + 100,
        }
    ]
    assert [log["event"] for log in logs if log["event"].startswith("herdr_usage")] == [
        "herdr_usage_estimated"
    ]


def test_a_run_that_used_the_browser_logs_a_summary_and_one_that_did_not_logs_none(herdr, tmp_path):
    service = make_service(tmp_path)
    herdr.reply = "r" * 400
    sessions = []

    def answer_with(browser_calls):
        run = ActiveRun(built=BuiltTools(), step_id=STEP, system_prompt="", browser_calls=browser_calls)
        with capture_logs() as logs:
            asyncio.run(service.answer(CONVERSATION, "q" * 40, "sonnet", Events(), STEP, run))
        sessions.append([log for log in logs if log["event"] == "browser_run_summary"])

    answer_with(browser_calls=0)
    answer_with(browser_calls=3)

    assert sessions[0] == []
    summary = sessions[1][0]
    assert summary["agent"] == AGENT
    assert summary["input_tokens"] > 0 and summary["output_tokens"] == 100  # noqa: PLR2004
    assert summary["elapsed_seconds"] >= 0


def test_a_transcript_with_no_assistant_line_is_estimated_too(herdr, tmp_path):
    service = make_service(tmp_path)
    claude_writes(herdr, transcript_dir(tmp_path) / "s1.jsonl", '{"type": "user"}')

    events, _ = used(service)

    assert events[0]["input_tokens"] > 0


def test_nothing_is_counted_when_the_agent_did_no_work(herdr, tmp_path):
    service = make_service(tmp_path)
    herdr.prompt_result = "stalled"
    events: list[dict] = []

    with metered(events.append), pytest.raises(HerdrFallback):
        answer(service)

    assert events == []


def test_claude_config_dir_and_the_setting_pick_the_claude_home(herdr, tmp_path, monkeypatch):
    work_dir = tmp_path / "work" / CONVERSATION
    name = re.sub(r"[^A-Za-z0-9]", "-", str(work_dir.resolve()))
    folder = tmp_path / "elsewhere" / "projects" / name
    folder.mkdir(parents=True)
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "elsewhere"))
    service = make_service(tmp_path, herdr_claude_home="")
    claude_writes(herdr, folder / "s1.jsonl", assistant_line("m1", output=12))

    events, _ = used(service)

    assert events[0]["output_tokens"] == 12


# --- the title Claude gives the conversation ---


def claude_ends_with(herdr, last_line):
    """Claude's final message is the answer and, as its last line, this (a title or nothing)."""
    herdr.reply = f"the answer\n\n{last_line}" if last_line is not None else "the answer"


def titles_of(events) -> list[str]:
    return [fields["title"] for fields in events.of(EventType.TITLE)]


def claude_md(tmp_path) -> str:
    return (tmp_path / "work" / CONVERSATION / "CLAUDE.md").read_text()


LATER_TURNS = [{"role": "user", "content": "first"}, {"role": "assistant", "content": "hi"}]


def test_the_first_turn_asks_claude_for_a_title_and_a_later_turn_does_not(herdr, tmp_path):
    service = make_service(tmp_path)

    answer(service)
    first = claude_md(tmp_path)
    first_message = prompts(herdr)[0]
    answer(service, text="more", history=LATER_TURNS)
    later = claude_md(tmp_path)

    assert "TITLE: <title>" in first
    assert "60" in first
    assert "TITLE:" in first_message
    assert "TITLE" not in later
    assert "TITLE" not in prompts(herdr)[1]
    # no file is asked for any more: the final message is the answer
    assert "title.txt" not in first
    assert "reply file" not in first


def test_the_title_line_is_cut_off_the_answer_and_sent_once(herdr, tmp_path):
    service = make_service(tmp_path)
    long_title = "Tìm hiểu về Python và lập trình bất đồng bộ trong thực tế sản xuất rất dài"
    claude_ends_with(herdr, f'TITLE: ## **"{long_title}."**')

    text, events = answer(service)

    assert text == "the answer"
    [title] = titles_of(events)
    assert title == long_title[:60].strip()
    assert len(title) <= 60  # noqa: PLR2004
    assert events.of(EventType.TITLE)[0]["step_id"] == STEP
    assert events.of(EventType.TOOL_RESULT)[0]["result"] == "the answer"


def test_quotes_marks_and_the_last_dot_are_taken_off(herdr, tmp_path):
    service = make_service(tmp_path)
    claude_ends_with(herdr, "title:   “`Fix the login bug`.”  ")

    text, events = answer(service)

    assert text == "the answer"
    assert titles_of(events) == ["Fix the login bug"]


@pytest.mark.parametrize("last_line", [None, "TITLE:", "TITLE:   ", 'TITLE: ""', "TITLE: **"])
def test_a_missing_or_empty_title_is_no_event_and_no_error(herdr, tmp_path, last_line):
    service = make_service(tmp_path)
    claude_ends_with(herdr, last_line)

    text, events = answer(service)

    assert text == "the answer"
    assert titles_of(events) == []


def test_a_title_line_in_the_middle_of_the_answer_is_left_alone(herdr, tmp_path):
    service = make_service(tmp_path)
    herdr.reply = "TITLE: not at the end\nthe rest of the answer"

    text, events = answer(service)

    assert text == "TITLE: not at the end\nthe rest of the answer"
    assert titles_of(events) == []


def test_a_later_turn_sends_no_title_but_still_hides_the_line(herdr, tmp_path):
    service = make_service(tmp_path)
    claude_ends_with(herdr, "TITLE: A title")

    text, events = answer(service, text="more", history=LATER_TURNS)

    assert text == "the answer"
    assert titles_of(events) == []


def test_no_title_is_sent_when_the_agent_did_no_work(herdr, tmp_path):
    service = make_service(tmp_path)
    herdr.prompt_result = "stalled"
    claude_ends_with(herdr, "TITLE: A title")
    events = Events()
    run = ActiveRun(built=BuiltTools(), step_id=STEP, system_prompt="")

    with pytest.raises(HerdrFallback):
        asyncio.run(service.answer(CONVERSATION, "hello", "sonnet", events, STEP, run))

    assert titles_of(events) == []


def test_the_title_language_rule_is_in_the_message_and_in_claude_md(herdr, tmp_path):
    answer(make_service(tmp_path))

    section = claude_md(tmp_path)
    reminder = prompts(herdr)[0]
    for text in (section, reminder):
        assert "at most 6 words" in text
        assert "language" in text
        assert "English message gets an English title" in text
    # nothing else decides the language
    assert "not the memory about the user" in section
    assert "not the language of the app" in section
    assert "mixed message" in section
    # one example pair of each language
    assert "Reading large CSV files in Python" in section
    assert "Đọc file CSV lớn tiết kiệm bộ nhớ" in section


# --- the Docker image: Claude runs as another user (HERDR_RUN_AS) ---


def test_run_as_calls_herdr_through_sudo_as_that_user_and_nothing_else_changes(herdr, tmp_path):
    service = make_service(tmp_path, herdr_run_as="claude")

    # the transcript is read through sudo too: here there is no sudo, so there is no reply
    answer(service)

    assert herdr.prefixes
    assert all(prefix == ["sudo", "-n", "-u", "claude", "-H"] for prefix in herdr.prefixes)


def test_without_run_as_herdr_is_called_directly(herdr, tmp_path):
    answer(make_service(tmp_path))

    assert all(prefix == [] for prefix in herdr.prefixes)


@pytest.mark.parametrize("user", ["root; id", "Claude", "-u", "a b", "x" * 40])
def test_a_run_as_that_is_not_a_user_name_is_refused_before_anything_runs(herdr, tmp_path, user):
    service = make_service(tmp_path, herdr_run_as=user)

    with pytest.raises(HerdrFallback):
        answer(service)

    assert herdr.calls == []


def test_the_files_of_a_conversation_are_shared_with_the_claude_user_by_group(herdr, tmp_path):
    service = make_service(tmp_path, herdr_run_as="claude")

    answer(service)

    work_dir = tmp_path / "work" / CONVERSATION
    for name in ("CLAUDE.md", ".mcp.json"):
        assert stat.S_IMODE((work_dir / name).stat().st_mode) == 0o660  # noqa: PLR2004
    # no run_as: the owner only
    other = make_service(tmp_path / "other")
    answer(other)
    other_dir = tmp_path / "other" / "work" / CONVERSATION
    assert stat.S_IMODE((other_dir / "CLAUDE.md").stat().st_mode) == 0o600  # noqa: PLR2004


def test_skip_permissions_adds_the_option_to_the_claude_command(herdr, tmp_path):
    answer(make_service(tmp_path, herdr_claude_skip_permissions=True), conversation=CONVERSATION)
    answer(make_service(tmp_path), conversation=OTHER_CONVERSATION)

    commands = [call[3] for call in herdr.commands("pane", "run")]
    assert commands[0].endswith("--dangerously-skip-permissions")
    assert "--dangerously-skip-permissions" not in commands[1]


def test_a_herdr_with_no_workspace_gets_one_and_the_tab_is_made_again(herdr, tmp_path):
    herdr.has_workspace = False

    text, _ = answer(make_service(tmp_path))

    assert text == "the answer"
    [workspace] = herdr.commands("workspace", "create")
    assert workspace[workspace.index("--label") + 1] == "duck-chat-workspace"
    assert len(herdr.commands("tab", "create")) == 2  # noqa: PLR2004


def test_a_missing_login_is_a_fallback_with_a_reason_and_no_tokens(herdr, tmp_path):
    herdr.reply = None
    herdr.screen = (
        "❯ hello\n  ⎿  Not logged in · Please run /login\n❯ Once fixed, resend your message"
    )
    service = make_service(tmp_path)

    events: list[dict] = []
    with metered(events.append), capture_logs() as logs, pytest.raises(HerdrFallback) as raised:
        answer(service)

    assert raised.value.reason == "the Claude agent needs a login"
    assert [log for log in logs if log["event"] == "herdr_login_needed"]
    assert events == []
    # the agent is closed: after the login, the next message starts a new one
    assert AGENT not in herdr.agents


def test_the_transcript_is_read_through_the_helper_when_claude_runs_as_another_user(
    monkeypatch, tmp_path
):
    commands = []
    lines = (
        assistant_line("m1", input_tokens=3, output=5)
        + "\n"
        + json.dumps(
            {
                "type": "assistant",
                "message": {"id": "m2", "content": [{"type": "text", "text": "from the helper"}]},
            }
        )
        + "\n"
    ).encode()

    def fake_run(command, **_options):
        commands.append(command)
        if command[-2] == "list":
            return subprocess.CompletedProcess(
                command, 0, json.dumps({"s.jsonl": [10, 1]}).encode(), b""
            )

        return subprocess.CompletedProcess(command, 0, lines[int(command[-1]) :], b"")

    monkeypatch.setattr(claude_transcript.subprocess, "run", fake_run)
    transcript = ClaudeTranscript("/home/claude/.claude", Path("/data/herdr/work/c1"), "claude")

    marks = transcript.mark()
    turn = transcript.read_since({"s.jsonl": 0})

    assert marks == {"s.jsonl": 10}
    assert turn.text == "from the helper"
    assert turn.usage.input_tokens == 3  # noqa: PLR2004
    prefix = ["sudo", "-n", "-u", "claude", "-H", "/usr/local/bin/duck-transcript"]
    assert all(command[:6] == prefix for command in commands)
    assert commands[0][6:] == ["list", "/home/claude/.claude/projects/-data-herdr-work-c1"]


def test_a_failing_helper_is_no_transcript_not_an_error(monkeypatch):
    def fake_run(command, **_options):
        return subprocess.CompletedProcess(command, 1, b"", b"sudo: a password is required")

    monkeypatch.setattr(claude_transcript.subprocess, "run", fake_run)
    transcript = ClaudeTranscript("/home/claude/.claude", Path("/data/herdr/work/c1"), "claude")

    assert transcript.mark() == {}
    assert transcript.read_since({}).text == ""


def test_a_claude_with_no_login_takes_no_prompt_and_the_login_is_the_reason(herdr, tmp_path):
    # the real Claude shows "Not logged in" and never works, so herdr sees the prompt stall
    herdr.prompt_result = "stalled"
    herdr.screen = "❯ hello\n  ⎿  Not logged in · Please run /login"
    service = make_service(tmp_path)

    with capture_logs() as logs, pytest.raises(HerdrFallback) as raised:
        answer(service)

    assert raised.value.reason == "the Claude agent needs a login"
    assert [log for log in logs if log["event"] == "herdr_login_needed"]
    assert AGENT not in herdr.agents


def test_a_stalled_prompt_with_another_screen_keeps_its_own_reason(herdr, tmp_path):
    herdr.prompt_result = "stalled"
    service = make_service(tmp_path)

    with pytest.raises(HerdrFallback) as raised:
        answer(service)

    assert raised.value.reason == "it did not take the message"


def test_two_first_messages_at_the_same_time_do_not_both_take_the_last_place(herdr, tmp_path):
    service = make_service(tmp_path, herdr_max_agents=1)
    herdr.hold_prompt = asyncio.Event()

    async def both():
        first = asyncio.create_task(
            service.answer(CONVERSATION, "a", "sonnet", Events(), STEP, new_run())
        )
        await asyncio.sleep(0.05)  # the first one is being answered: its agent is not idle yet
        second = asyncio.create_task(
            service.answer(OTHER_CONVERSATION, "b", "sonnet", Events(), STEP, new_run())
        )
        await asyncio.sleep(0.05)
        herdr.hold_prompt.set()

        return await asyncio.gather(first, second, return_exceptions=True)

    first, second = asyncio.run(both())

    assert first == "the answer"
    assert isinstance(second, HerdrFallback)
    assert "in use" in second.reason
    assert OTHER_AGENT not in herdr.agents


def new_run() -> ActiveRun:
    return ActiveRun(built=BuiltTools(), step_id=STEP, system_prompt="You are Duck.")


# --- Claude may read only inside its work folder ---


@pytest.mark.parametrize("skips_permissions", [True, False])
def test_claude_starts_with_the_read_guard_and_no_file_mentions(herdr, tmp_path, skips_permissions):
    answer(make_service(tmp_path, herdr_claude_skip_permissions=skips_permissions))

    work_dir = tmp_path / "work" / CONVERSATION
    command = herdr.commands("pane", "run")[0][3]
    assert f"--settings {work_dir / '.duck-settings.json'} " in command
    assert "CLAUDE_CODE_DISABLE_ATTACHMENTS=1 " in command
    assert "CLAUDE_CODE_DISABLE_FILE_MENTIONS=1 " in command

    settings = json.loads((work_dir / ".duck-settings.json").read_text())
    hook = settings["hooks"]["PreToolUse"][0]
    assert hook["matcher"] == "*"
    assert hook["hooks"][0]["command"].endswith(
        f"duck-read-guard {work_dir} {MCP_TOOL_PREFIX} || exit 2"
    )


def test_in_the_image_the_installed_guard_is_used(herdr, tmp_path):
    answer(make_service(tmp_path, herdr_run_as="claude"))

    settings = (tmp_path / "work" / CONVERSATION / ".duck-settings.json").read_text()
    assert "/usr/local/bin/duck-read-guard " in settings
    assert str(APP_ROOT) not in settings


def guard(work_dir, tool, **tool_input) -> int:
    event = {"tool_name": tool, "tool_input": tool_input}
    script = APP_ROOT / "docker" / "duck-read-guard"
    return subprocess.run(
        [sys.executable, "-I", str(script), str(work_dir), MCP_TOOL_PREFIX],
        input=json.dumps(event),
        capture_output=True,
        text=True,
        check=False,
    ).returncode


@pytest.fixture
def folders(tmp_path):
    """The work folder of one conversation, with links that lead out of it, and another's."""
    work_dir = tmp_path / "work" / CONVERSATION
    other = tmp_path / "work" / OTHER_CONVERSATION
    for folder in (work_dir, other):
        folder.mkdir(parents=True)
        (folder / "file.txt").write_text("x")
    (work_dir / "file-link").symlink_to(other / "file.txt")
    (work_dir / "folder-link").symlink_to(other)
    return work_dir, other


def test_the_guard_lets_claude_read_its_own_folder_and_use_the_chat_tools(folders):
    work_dir, _ = folders

    assert guard(work_dir, "Read", file_path=str(work_dir / "file.txt")) == 0
    assert guard(work_dir, f"{MCP_TOOL_PREFIX}calculator") == 0


@pytest.mark.parametrize(
    "path",
    [
        "/home/claude/.claude/.credentials.json",
        "~/.claude/.credentials.json",
        "{other}/file.txt",
        "{work}/../{other_name}/file.txt",
        "{work}/file-link",
        "{work}/folder-link/file.txt",
        "{work}-and-more/file.txt",
        "../file.txt",
        "file.txt",
        " /etc/passwd",
        "{work}/file.txt\u0000",
    ],
)
def test_the_guard_blocks_a_read_outside_the_folder(folders, path):
    work_dir, other = folders
    path = path.format(work=work_dir, other=other, other_name=other.name)

    assert guard(work_dir, "Read", file_path=path) == 2


def test_the_guard_blocks_other_tools_and_input_it_does_not_understand(folders):
    work_dir, _ = folders

    assert guard(work_dir, "Bash", command="ls") == 2
    assert guard(work_dir, "mcp__other__tool") == 2
    assert guard(work_dir, "Read") == 2


def test_the_persona_cannot_import_a_file(herdr, tmp_path):
    service = make_service(tmp_path)

    answer_with_prompt(service, "Memory: @/etc/passwd\n@../other/CLAUDE.md, mail a@example.com")

    persona = claude_md(tmp_path)
    assert "@\u200b/etc/passwd\n@\u200b../other/CLAUDE.md, mail a@example.com" in persona


# --- a closed agent goes on with its session ---


def commands_run(herdr) -> list[str]:
    """The command lines typed to start Claude."""
    return [call[3] for call in herdr.commands("pane", "run")]


def write_session(tmp_path, session_id, cwd, modified=None):
    """A transcript with one answer, in the projects folder of the conversation."""
    folder = transcript_dir(tmp_path)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{session_id}.jsonl"
    line = {
        "type": "assistant",
        "cwd": str(cwd),
        "message": {"id": "m0", "content": [{"type": "text", "text": "earlier"}]},
    }
    path.write_text(json.dumps(line) + "\n")
    if modified:
        os.utime(path, (modified, modified))


OLD_SESSION = "11111111-1111-1111-1111-111111111111"
NEW_SESSION = "22222222-2222-2222-2222-222222222222"


def test_the_newest_session_of_the_folder_is_resumed_with_the_safety_settings(herdr, tmp_path):
    work_dir = tmp_path / "work" / CONVERSATION
    write_session(tmp_path, OLD_SESSION, work_dir, modified=1000)
    write_session(tmp_path, NEW_SESSION, work_dir, modified=2000)

    # a new service, as after a restart of the agent server
    answer(make_service(tmp_path), history=EARLIER_TURNS)

    [command] = commands_run(herdr)
    assert command.endswith(f"--resume {NEW_SESSION}")
    assert f"--settings {work_dir / '.duck-settings.json'} " in command
    assert "--strict-mcp-config" in command
    assert "CLAUDE_CODE_DISABLE_FILE_MENTIONS=1 " in command
    assert "CLAUDE_CODE_RESUME_TOKEN_THRESHOLD=1000000000 " in command
    assert "what is a thread?" not in prompts(herdr)[0]


@pytest.mark.parametrize(
    ("session_id", "cwd"),
    [
        (OLD_SESSION, "/somewhere/else"),
        ("not-a-session-id", None),
    ],
)
def test_a_session_that_is_not_this_folders_is_not_resumed(herdr, tmp_path, session_id, cwd):
    write_session(tmp_path, session_id, cwd or tmp_path / "work" / CONVERSATION)

    answer(make_service(tmp_path), history=EARLIER_TURNS)

    assert "--resume" not in commands_run(herdr)[0]
    assert "what is a thread?" in prompts(herdr)[0]


@pytest.mark.parametrize("failure", ["does not start", "asks a question"])
def test_a_session_that_cannot_be_resumed_gives_a_new_one_with_the_recap(
    herdr, tmp_path, monkeypatch, failure
):
    write_session(tmp_path, OLD_SESSION, tmp_path / "work" / CONVERSATION)
    handle = herdr.handle

    def fail_the_resume(args):
        is_resuming = bool(commands_run(herdr)) and "--resume" in commands_run(herdr)[-1]
        if args[:2] == ["agent", "rename"] and is_resuming:
            if failure == "does not start":
                return herdr.fail("agent_not_found", "No conversation found")

            result = handle(args)
            herdr.agents[AGENT]["status"] = "blocked"
            return result

        return handle(args)

    monkeypatch.setattr(herdr, "handle", fail_the_resume)

    text, _ = answer(make_service(tmp_path), history=EARLIER_TURNS)

    assert text == "the answer"
    assert len(commands_run(herdr)) == TWO_PROMPTS
    assert "--resume" not in commands_run(herdr)[1]
    assert "what is a thread?" in prompts(herdr)[0]
    assert len(herdr.commands("tab", "close")) == 1
    assert herdr.commands("pane", "send-text") == []


def test_a_new_model_resumes_the_session(herdr, tmp_path):
    service = make_service(tmp_path)
    answer(service, alias="sonnet")

    answer(service, alias="opus", history=EARLIER_TURNS)

    assert commands_run(herdr)[1].endswith(f"--resume {SESSION}")
    assert "claude --model opus " in commands_run(herdr)[1]


def test_a_resumed_turn_counts_only_its_own_tokens(herdr, tmp_path):
    herdr.reply = None
    path = transcript_dir(tmp_path) / f"{OLD_SESSION}.jsonl"
    write_session(tmp_path, OLD_SESSION, tmp_path / "work" / CONVERSATION)
    with path.open("a") as transcript:
        transcript.write(assistant_line("old", input_tokens=500, output=500) + "\n")
    claude_writes(herdr, path, assistant_line("new", input_tokens=3, output=7))

    events, _ = used(make_service(tmp_path))

    assert (events[-1]["input_tokens"], events[-1]["output_tokens"]) == (3, 7)


# --- making room ---

THIRD_CONVERSATION = "77777777-2222-3333-4444-555555555555"
THIRD_AGENT = "duck-chat-77777777"
USER = "user-1"
OTHER_USER = "user-2"


def say(service, conversation, user_id):
    return asyncio.run(
        service.answer(
            conversation,
            "hi",
            "sonnet",
            Events(),
            STEP,
            new_run(),
            user_id=user_id,
        )
    )


def test_the_finished_agents_of_the_same_user_are_closed_and_no_other(herdr, tmp_path):
    service = make_service(tmp_path)
    say(service, CONVERSATION, USER)
    say(service, OTHER_CONVERSATION, OTHER_USER)

    say(service, THIRD_CONVERSATION, USER)

    assert AGENT not in herdr.agents
    assert OTHER_AGENT in herdr.agents
    assert THIRD_AGENT in herdr.agents
    assert set(DEVELOPER_AGENTS) <= set(herdr.agents)


@pytest.mark.parametrize("state", ["working", "blocked"])
def test_an_agent_of_the_same_user_that_has_not_finished_stays(herdr, tmp_path, state):
    service = make_service(tmp_path)
    say(service, CONVERSATION, USER)
    herdr.agents[AGENT]["status"] = state

    say(service, OTHER_CONVERSATION, USER)

    assert AGENT in herdr.agents


def test_an_agent_that_is_answering_stays(herdr, tmp_path):
    service = make_service(tmp_path, herdr_max_agents=1)
    say(service, CONVERSATION, USER)
    service._busy.add(AGENT)

    with pytest.raises(HerdrFallback):
        say(service, OTHER_CONVERSATION, USER)

    assert AGENT in herdr.agents


def test_when_all_places_are_taken_the_longest_idle_agent_is_closed(herdr, tmp_path):
    clock = Clock()
    service = make_service(tmp_path, clock, herdr_max_agents=2)
    say(service, OTHER_CONVERSATION, "a")
    clock.now += ONE_MINUTE
    say(service, CONVERSATION, "b")
    clock.now += ONE_MINUTE

    assert say(service, THIRD_CONVERSATION, "c") == "the answer"

    assert OTHER_AGENT not in herdr.agents
    assert AGENT in herdr.agents
    assert THIRD_AGENT in herdr.agents


def test_the_guard_command_the_service_writes_lets_a_chat_tool_through(herdr, tmp_path):
    answer(make_service(tmp_path))
    work_dir = tmp_path / "work" / CONVERSATION
    settings = json.loads((work_dir / ".duck-settings.json").read_text())
    command = settings["hooks"]["PreToolUse"][0]["hooks"][0]["command"]
    # the name Claude gives a tool of the server the service puts in .mcp.json
    [server] = json.loads((work_dir / ".mcp.json").read_text())["mcpServers"]
    assert server == MCP_SERVER_NAME

    def run(tool) -> int:
        event = {"tool_name": tool, "tool_input": {}}
        return subprocess.run(
            command,
            shell=True,
            input=json.dumps(event),
            capture_output=True,
            text=True,
            check=False,
        ).returncode

    assert run(f"mcp__{server}__save_memory") == 0
    assert run("mcp__other__save_memory") == 2
