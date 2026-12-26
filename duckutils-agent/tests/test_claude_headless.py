"""The headless Claude route: a fake process writes the stream-json lines Claude Code writes
(shaped like the ones recorded with Claude Code 2.1.358), and the events of the chat are checked."""

import asyncio
import json
from pathlib import Path

import pytest

from src.core.config import Settings
from src.core.events import EventType
from src.llm.usage import metered
from src.services.chat.chat_tools import ActiveRun
from src.services.chat.claude_errors import ClaudeFallback
from src.services.chat.claude_headless_chat_service import ClaudeHeadlessChatService
from src.services.chat.claude_stream import ClaudeStreamMapper, TitleHold
from tests.test_claude_mcp import make_server, start_run

SESSION = "da3cec8c-8024-4d7a-b0ce-1e173ea511c2"
STEP = "chat.reply"
CONVERSATION = "11111111-2222-3333-4444-555555555555"


# --- the lines of Claude Code ---


def stream(event: dict) -> dict:
    return {"type": "stream_event", "event": event}


def init(session=SESSION) -> dict:
    return {"type": "system", "subtype": "init", "session_id": session, "tools": []}


def text_message(*pieces: str, input_tokens=2) -> list[dict]:
    """A message of the API in pieces, as `--include-partial-messages` writes it."""
    usage = {"input_tokens": input_tokens, "cache_creation_input_tokens": 100}
    return [
        stream({"type": "message_start", "message": {"usage": usage}}),
        stream({"type": "content_block_start", "content_block": {"type": "text", "text": ""}}),
        *(
            stream(
                {"type": "content_block_delta", "delta": {"type": "text_delta", "text": piece}}
            )
            for piece in pieces
        ),
        {"type": "assistant", "message": {"content": [{"type": "text", "text": "".join(pieces)}]}},
        stream({"type": "content_block_stop"}),
        stream({"type": "message_delta", "usage": {"output_tokens": 22}}),
        stream({"type": "message_stop"}),
    ]


def tool_message(name: str, tool_input: dict, call_id="toolu_1") -> list[dict]:
    return [
        stream({"type": "message_start", "message": {"usage": {"input_tokens": 3}}}),
        stream({"type": "content_block_start", "content_block": {"type": "tool_use", "id": call_id, "name": name}}),
        {
            "type": "assistant",
            "message": {"content": [{"type": "tool_use", "id": call_id, "name": name, "input": tool_input}]},
        },
        stream({"type": "message_delta", "usage": {"output_tokens": 10}}),
    ]


def tool_result(text: str, call_id="toolu_1", is_error=False) -> dict:
    return {
        "type": "user",
        "message": {
            "content": [
                {
                    "type": "tool_result",
                    "tool_use_id": call_id,
                    "content": [{"type": "text", "text": text}],
                    "is_error": is_error,
                }
            ]
        },
    }


def result(text="", is_error=False, usage=None) -> dict:
    return {
        "type": "result",
        "subtype": "error_during_execution" if is_error else "success",
        "is_error": is_error,
        "result": text,
        "session_id": SESSION,
        "usage": usage
        or {
            "input_tokens": 2,
            "cache_creation_input_tokens": 5158,
            "cache_read_input_tokens": 0,
            "output_tokens": 22,
        },
    }


class Events:
    def __init__(self):
        self.items: list[tuple[str, dict]] = []

    def __call__(self, type_, **fields):
        self.items.append((type_, fields))

    def of(self, type_) -> list[dict]:
        return [fields for kind, fields in self.items if kind == type_]

    def text(self) -> str:
        return "".join(fields["text"] for fields in self.of(EventType.TOKEN))


def feed(mapper: ClaudeStreamMapper, lines: list[dict]) -> None:
    for line in lines:
        mapper.handle(line)


# --- the mapping ---


def test_the_text_arrives_in_pieces_as_token_events():
    events = Events()
    mapper = ClaudeStreamMapper(events, STEP)

    feed(mapper, [init(), *text_message("Hi,", " I'm DuckAI", ". What can I help you with?"), result()])

    assert [fields["text"] for fields in events.of(EventType.TOKEN)] == [
        "Hi,",
        " I'm DuckAI",
        ". What can I help you with?",
    ]
    assert mapper.text == "Hi, I'm DuckAI. What can I help you with?"
    assert mapper.session_id == SESSION


def test_the_usage_is_the_one_of_the_result_event_and_counts_the_cache():
    mapper = ClaudeStreamMapper(Events(), STEP)

    feed(mapper, [init(), *text_message("Hi"), result()])

    assert mapper.usage.input_tokens == 2 + 5158
    assert mapper.usage.output_tokens == 22
    assert mapper.usage.cache_creation_input_tokens == 5158


def test_without_a_result_the_usage_is_what_the_messages_said():
    mapper = ClaudeStreamMapper(Events(), STEP)

    feed(mapper, [*text_message("Hi", input_tokens=7)])

    assert mapper.usage.input_tokens == 7 + 100
    assert mapper.usage.output_tokens == 22


def test_the_tools_of_the_chat_are_left_to_the_mcp_server_but_another_tool_is_reported():
    events = Events()
    mapper = ClaudeStreamMapper(events, STEP)

    feed(
        mapper,
        [
            *tool_message("mcp__duck__calculator", {"expression": "1+1"}, "a"),
            tool_result("2", "a"),
            *tool_message("Read", {"file_path": "attachments/a.txt"}, "b"),
            tool_result("file text", "b"),
        ],
    )

    # the calculator is reported by the MCP server itself: not twice
    assert events.of(EventType.TOOL_CALL) == [
        {"step_id": STEP, "tool": "Read", "args": {"file_path": "attachments/a.txt"}}
    ]
    assert events.of(EventType.TOOL_RESULT) == [
        {"step_id": STEP, "tool": "Read", "ok": True, "result": "file text"}
    ]


def test_text_after_a_tool_is_a_new_paragraph_not_glued_to_the_text_before():
    events = Events()
    mapper = ClaudeStreamMapper(events, STEP)

    feed(
        mapper,
        [
            *text_message("Let me calculate."),
            *tool_message("mcp__duck__calculator", {}),
            tool_result("7"),
            *text_message("The answer is 7."),
        ],
    )

    assert events.text() == "Let me calculate.\n\nThe answer is 7."


def test_thinking_is_sent_as_thinking_events():
    events = Events()
    mapper = ClaudeStreamMapper(events, STEP)

    feed(
        mapper,
        [
            stream({"type": "content_block_start", "content_block": {"type": "thinking"}}),
            stream({"type": "content_block_delta", "delta": {"type": "thinking_delta", "thinking": "hmm"}}),
        ],
    )

    assert events.of(EventType.THINKING) == [{"step_id": STEP, "text": "hmm"}]


def test_a_claude_without_partial_messages_gives_the_whole_text_once():
    events = Events()
    mapper = ClaudeStreamMapper(events, STEP)

    feed(mapper, [{"type": "assistant", "message": {"content": [{"type": "text", "text": "Whole."}]}}])

    assert events.text() == "Whole."


def test_a_title_last_line_is_never_shown_and_is_read_at_the_end():
    events = Events()
    mapper = ClaudeStreamMapper(events, STEP, wants_title=True)

    feed(mapper, [*text_message("Hello there.\n\n", "TIT", "LE: A greeting")])
    mapper.finish()

    assert events.text() == "Hello there."
    assert mapper.text == "Hello there."
    assert mapper.title == "A greeting"


def test_text_that_only_starts_like_a_title_is_shown_in_the_end():
    hold = TitleHold()

    shown = [hold.feed("Titles are"), hold.feed(" fun")]

    assert "".join(shown) == "Titles are fun"
    assert hold.finish() == ("", "")


# --- the service with a fake process ---


class FakeStream:
    """The output of the process: the lines, then the end (or a pause that never ends)."""

    def __init__(self, lines: list[bytes], hang=False, on_line=None):
        self._lines = lines
        self._hang = hang
        self._on_line = on_line
        self._index = 0

    def __aiter__(self):
        return self

    async def __anext__(self):
        if self._index < len(self._lines):
            line = self._lines[self._index]
            if self._on_line:
                self._on_line(self._index)
            self._index += 1
            return line

        if self._hang:
            await asyncio.sleep(3600)

        raise StopAsyncIteration


class FakeStdin:
    def __init__(self):
        self.data = b""
        self.closed = False

    def write(self, data):
        self.data += data

    async def drain(self):
        pass

    def close(self):
        self.closed = True


class FakeProcess:
    def __init__(self, lines, error_output=b"", hang=False, on_line=None):
        self.stdin = FakeStdin()
        self.stdout = FakeStream(lines, hang, on_line)
        self.stderr = SimpleReader(error_output)
        self.returncode = None
        self.terminated = False

    def terminate(self):
        self.terminated = True
        self.returncode = -15

    def kill(self):
        self.returncode = -9

    async def wait(self):
        return self.returncode


class SimpleReader:
    def __init__(self, data):
        self._data = data

    async def read(self):
        return self._data


def encode(events: list[dict]) -> list[bytes]:
    return [(json.dumps(event) + "\n").encode() for event in events]


class Claude:
    """The fake `claude`: a turn of lines for each start, and what each start was given."""

    def __init__(self, *turns: list[dict], error_output=b"", hang=False, on_line=None):
        self.turns = list(turns)
        self.error_output = error_output
        self.hang = hang
        self.on_line = on_line
        self.commands: list[list[str]] = []
        self.environments: list[dict] = []
        self.folders: list[Path] = []
        self.processes: list[FakeProcess] = []

    async def __call__(self, command, env, cwd):
        self.commands.append(command)
        self.environments.append(env)
        self.folders.append(cwd)
        lines = self.turns.pop(0) if self.turns else []
        process = FakeProcess(encode(lines), self.error_output, self.hang, self.on_line)
        self.processes.append(process)

        return process


def make_service(tmp_path, claude, **settings):
    values = {
        "herdr_work_dir": str(tmp_path / "work"),
        "herdr_mcp_secret": "test-secret",
    }
    values.update(settings)

    return ClaudeHeadlessChatService(Settings(**values), spawn=claude)


def make_run() -> ActiveRun:
    server, registry, builder = make_server()
    events = Events()
    start_run(registry, builder, events)

    return registry.runs[CONVERSATION]


def answer(service, events=None, text="hi", history=None, run=None, model="sonnet", conversation=CONVERSATION):
    events = events if events is not None else Events()

    reply = asyncio.run(
        service.answer(
            conversation,
            text,
            model,
            events,
            STEP,
            run or make_run(),
            history=history,
        )
    )

    return reply, events


HI = [init(), *text_message("Hi,", " there."), result("Hi, there.")]


def test_the_reply_streams_and_the_command_is_headless_with_every_safety_flag(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude)

    reply, events = answer(service, history=[{"role": "user", "content": "x"}])

    assert reply == "Hi, there."
    assert [fields["text"] for fields in events.of(EventType.TOKEN)] == ["Hi,", " there."]

    command = claude.commands[0]
    assert command[:2] == ["claude", "--print"]
    assert command[command.index("--output-format") + 1] == "stream-json"
    assert "--include-partial-messages" in command
    assert command[command.index("--permission-prompts") + 1] == "none"
    assert command[command.index("--tools") + 1] == "Read"
    assert "--no-chrome" in command
    assert "--disable-slash-commands" in command
    assert "--strict-mcp-config" in command
    assert command[command.index("--allowedTools") + 1] == "mcp__duck"
    assert command[command.index("--model") + 1] == "sonnet"
    assert "--resume" not in command
    assert "--dangerously-skip-permissions" not in command

    # the folder of the conversation, with the settings (the read guard), the MCP bridge and CLAUDE.md
    work_dir = claude.folders[0]
    assert work_dir == tmp_path / "work" / CONVERSATION
    assert "PreToolUse" in (work_dir / ".duck-settings.json").read_text()
    assert (work_dir / ".mcp.json").is_file()
    assert (work_dir / "CLAUDE.md").is_file()
    assert Path(command[command.index("--settings") + 1]) == work_dir / ".duck-settings.json"
    assert claude.environments[0]["ENABLE_TOOL_SEARCH"] == "false"
    assert claude.environments[0]["CLAUDE_CODE_DISABLE_ATTACHMENTS"] == "1"


def test_the_message_goes_in_on_the_input_not_on_the_command_line(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude)

    answer(service, text="what is /etc/passwd")

    process = claude.processes[0]
    assert b"what is /etc/passwd" in process.stdin.data
    assert process.stdin.closed
    assert not any("passwd" in part for part in claude.commands[0])


def test_the_next_message_goes_on_in_the_same_session(tmp_path):
    claude = Claude(HI, HI)
    service = make_service(tmp_path, claude)
    history = [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "Hi"}]

    answer(service)
    answer(service, text="and again", history=history)

    second = claude.commands[1]
    assert second[second.index("--resume") + 1] == SESSION

    # a session that goes on needs no recap
    assert b"The conversation so far" not in claude.processes[1].stdin.data


def test_a_new_session_in_a_conversation_that_has_gone_on_gets_a_recap(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude)
    history = [{"role": "user", "content": "earlier question"}]

    answer(service, history=history)

    assert b"earlier question" in claude.processes[0].stdin.data


def test_the_usage_of_the_result_is_counted_for_the_run(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude)
    totals = []

    with metered(totals.append):
        answer(service)

    assert totals[-1]["input_tokens"] == 2 + 5158
    assert totals[-1]["output_tokens"] == 22


def test_the_title_of_the_first_message_is_an_event_and_not_in_the_text(tmp_path):
    claude = Claude([init(), *text_message("Hello.\n\n", "TITLE: A greeting"), result()])
    service = make_service(tmp_path, claude)

    reply, events = answer(service)

    assert reply == "Hello."
    assert events.text() == "Hello."
    assert events.of(EventType.TITLE) == [{"step_id": STEP, "title": "A greeting"}]


def test_a_tool_of_claude_shows_while_it_works(tmp_path):
    claude = Claude(
        [
            init(),
            *tool_message("Read", {"file_path": "attachments/a.txt"}),
            tool_result("contents"),
            *text_message("It says contents."),
            result(),
        ]
    )
    service = make_service(tmp_path, claude)

    reply, events = answer(service, history=[{"role": "user", "content": "x"}])

    assert reply == "It says contents."
    assert [fields["tool"] for fields in events.of(EventType.TOOL_CALL)] == ["Read"]
    assert [fields["tool"] for fields in events.of(EventType.TOOL_RESULT)] == ["Read"]


def test_ask_user_ends_the_turn_and_the_process_is_stopped(tmp_path):
    run = make_run()
    lines = [
        init(),
        *text_message("One question."),
        *tool_message("mcp__duck__ask_user", {"question": "Which?"}),
        tool_result("The question was shown."),
        *text_message("This must not be shown."),
        result(),
    ]
    # the MCP server marks the run when the tool has run, before Claude writes its result
    marks_run = lambda index: setattr(run, "ended_turn", True) if lines[index].get("type") == "user" else None
    claude = Claude(lines, on_line=marks_run)
    service = make_service(tmp_path, claude)

    reply, events = answer(service, run=run, history=[{"role": "user", "content": "x"}])

    assert reply == ""
    assert "This must not be shown." not in events.text()
    assert claude.processes[0].terminated


def test_a_failed_turn_without_text_falls_back_to_the_normal_model(tmp_path):
    claude = Claude([init(), result("something broke", is_error=True)])
    service = make_service(tmp_path, claude)

    with pytest.raises(ClaudeFallback) as error:
        answer(service)

    assert error.value.reason == "it could not be started"


def test_a_missing_login_gives_the_login_reason(tmp_path):
    claude = Claude([result("Not logged in · Please run /login", is_error=True)])
    service = make_service(tmp_path, claude)

    with pytest.raises(ClaudeFallback) as error:
        answer(service)

    assert error.value.reason == "the Claude agent needs a login"


def test_a_process_that_cannot_start_falls_back(tmp_path):
    async def no_claude(command, env, cwd):
        raise FileNotFoundError("claude")

    service = make_service(tmp_path, no_claude)

    with pytest.raises(ClaudeFallback):
        answer(service)


def test_a_failure_after_some_text_keeps_the_text(tmp_path):
    claude = Claude([init(), *text_message("Half an answer"), result("crashed", is_error=True)])
    service = make_service(tmp_path, claude)

    reply, _ = answer(service)

    assert reply == "Half an answer"


def test_a_session_that_is_gone_starts_again_with_a_recap(tmp_path):
    claude = Claude(HI, [result("No conversation found with session ID", is_error=True)], HI)
    service = make_service(tmp_path, claude)
    history = [{"role": "user", "content": "earlier"}]

    answer(service)
    answer(service, history=history)

    assert "--resume" in claude.commands[1]
    assert "--resume" not in claude.commands[2]
    assert b"earlier" in claude.processes[2].stdin.data


def test_a_turn_that_takes_too_long_is_stopped_with_a_note(tmp_path):
    claude = Claude([init(), *text_message("Working")], hang=True)
    service = make_service(tmp_path, claude, herdr_chat_timeout_seconds=1)

    reply, events = answer(service)

    assert reply.startswith("Working")
    assert "longer than expected" in reply
    assert claude.processes[0].terminated


def test_stopping_the_run_stops_the_process(tmp_path):
    claude = Claude([init()], hang=True)
    service = make_service(tmp_path, claude)

    async def stop_it():
        task = asyncio.create_task(
            service.answer(CONVERSATION, "hi", "sonnet", Events(), STEP, make_run())
        )
        await asyncio.sleep(0.2)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(stop_it())

    assert claude.processes[0].terminated


def test_a_second_message_while_one_is_answered_is_not_started(tmp_path):
    claude = Claude([init()], hang=True)
    service = make_service(tmp_path, claude)

    async def two_messages():
        first = asyncio.create_task(
            service.answer(CONVERSATION, "one", "sonnet", Events(), STEP, make_run())
        )
        await asyncio.sleep(0.2)
        second = await service.answer(CONVERSATION, "two", "sonnet", Events(), STEP, make_run())
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first

        return second

    assert "still working" in asyncio.run(two_messages())
    assert len(claude.commands) == 1


def test_the_run_is_known_to_the_mcp_server_only_while_the_message_is_answered(tmp_path):
    runs = {}
    seen = []

    class Looking(Claude):
        async def __call__(self, command, env, cwd):
            seen.append(CONVERSATION in runs)
            return await super().__call__(command, env, cwd)

    service = ClaudeHeadlessChatService(
        Settings(herdr_work_dir=str(tmp_path / "w"), herdr_mcp_secret="s"),
        spawn=Looking(HI),
        runs=runs,
    )

    answer(service)

    assert seen == [True]
    assert service.active_run(CONVERSATION) is None


def test_the_conversation_id_cannot_make_a_path_outside_the_folder(tmp_path):
    service = make_service(tmp_path, Claude(HI))

    with pytest.raises(ClaudeFallback):
        answer(service, conversation="../outside")


def test_a_model_alias_that_is_not_plain_is_refused(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude)

    with pytest.raises(ClaudeFallback):
        answer(service, model="--dangerously-skip-permissions")

    assert claude.commands == []


def test_skip_permissions_is_used_only_when_the_server_setting_says_so(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude, herdr_claude_skip_permissions=True)

    answer(service)

    assert "--dangerously-skip-permissions" in claude.commands[0]
    assert "--permission-prompts" not in claude.commands[0]


def test_another_user_runs_claude_through_sudo_with_a_clean_environment(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude, herdr_run_as="claude")

    answer(service)

    command = claude.commands[0]
    assert command[:5] == ["sudo", "-n", "-u", "claude", "-H"]
    assert "ENABLE_TOOL_SEARCH=false" in command
    assert command.index("claude", 5) > command.index("ENABLE_TOOL_SEARCH=false")

    # nothing of the agent's own environment is handed on
    assert set(claude.environments[0]) == {"PATH"}


@pytest.mark.parametrize("user", ["root; id", "Claude", "-u", "a b", "x" * 40])
def test_a_run_as_that_is_not_a_user_name_is_refused_before_anything_runs(tmp_path, user):
    claude = Claude(HI)
    service = make_service(tmp_path, claude, herdr_run_as=user)

    with pytest.raises(ClaudeFallback):
        answer(service)

    assert claude.commands == []


def test_the_session_is_found_again_after_a_restart(tmp_path):
    first = Claude(HI)
    answer(make_service(tmp_path, first))

    # a new service object: nothing is kept in memory
    second = Claude(HI)
    answer(make_service(tmp_path, second), history=[{"role": "user", "content": "hi"}])

    assert (tmp_path / "work" / CONVERSATION / ".claude-session").read_text() == SESSION
    assert second.commands[0][second.commands[0].index("--resume") + 1] == SESSION


def test_a_session_file_that_is_not_a_session_id_is_not_used(tmp_path):
    work_dir = tmp_path / "work" / CONVERSATION
    work_dir.mkdir(parents=True)
    (work_dir / ".claude-session").write_text("--dangerously-skip-permissions")
    claude = Claude(HI)

    answer(make_service(tmp_path, claude))

    assert "--resume" not in claude.commands[0]
    assert "--dangerously-skip-permissions" not in claude.commands[0]


def test_the_work_folder_and_the_secret_are_checked_before_claude_runs(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude, herdr_mcp_secret="")

    assert asyncio.run(service.is_available()) is False
    with pytest.raises(ClaudeFallback) as refused:
        answer(service)

    assert refused.value.reason == "the Claude agents are not set up safely"
    assert claude.commands == []


def test_the_first_turn_asks_for_a_title_in_the_message_and_a_later_turn_does_not(tmp_path):
    claude = Claude(HI, HI)
    service = make_service(tmp_path, claude)

    answer(service)
    answer(service, history=[{"role": "user", "content": "hi"}])

    assert b"TITLE:" in claude.processes[0].stdin.data
    assert b"TITLE:" not in claude.processes[1].stdin.data


def test_the_prompt_tells_claude_to_stay_in_its_folder_and_starts_with_our_words(tmp_path):
    claude = Claude(HI)
    service = make_service(tmp_path, claude)

    answer(service, text="/clear everything")

    prompt = claude.processes[0].stdin.data.decode()
    assert prompt.startswith("You are answering a message from a user of the DuckAI chat")
    assert f"Work only inside {tmp_path / 'work' / CONVERSATION}" in prompt


def test_the_recap_says_that_earlier_messages_had_files_without_naming_them(tmp_path):
    claude = Claude(HI)
    history = [
        {"role": "user", "content": "read it", "attachments": [{"file_name": "secret-plan.pdf"}]},
        {"role": "assistant", "content": "done"},
    ]

    answer(make_service(tmp_path, claude), history=history)

    prompt = claude.processes[0].stdin.data.decode()
    assert "(Earlier messages had attachments that you cannot see.)" in prompt
    assert "secret-plan" not in prompt
