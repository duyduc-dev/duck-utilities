"""The tools of the chat served to a Claude agent over MCP, with a fake Claude: the endpoint is called directly."""

import asyncio
import json

import httpx

from src.core.config import Settings
from src.core.events import EventType
from src.services.chat import chat_tools as tools_module
from src.services.chat.chat_tools import (
    ActiveRun,
    ChatRunContext,
    ChatToolBuilder,
)
from src.services.chat.claude_mcp_server import ClaudeMcpServer
from src.services.chat.mcp_token import conversation_of, make_token
from src.services.file_content_service import FileContentService

SECRET = "test-secret"
CONVERSATION = "11111111-2222-3333-4444-555555555555"
STEP = "chat.reply"
HEADERS = {
    "accept": "application/json, text/event-stream",
    "content-type": "application/json",
}


class FakeClaude:
    """Only what the MCP server asks of the Claude agent service: the run of a conversation."""

    def __init__(self):
        self.runs: dict[str, ActiveRun] = {}

    def active_run(self, conversation_id):
        return self.runs.get(conversation_id)


class Events:
    def __init__(self):
        self.items: list[tuple[str, dict]] = []

    def __call__(self, type_, **fields):
        self.items.append((type_, fields))

    def of(self, type_) -> list[dict]:
        return [fields for kind, fields in self.items if kind == type_]


def make_server(chat_tools="calculator,current_time,create_file,ask_user"):
    settings = Settings(chat_tools=chat_tools, herdr_mcp_secret=SECRET)
    builder = ChatToolBuilder(settings, settings.chat_tool_names)
    claude = FakeClaude()

    return ClaudeMcpServer(settings, claude, builder), claude, builder


def start_run(claude, builder, events, conversation=CONVERSATION) -> ActiveRun:
    built = builder.build(
        ChatRunContext(
            config={"configurable": {"emit": events}},
            step_id=STEP,
            turns=[{"role": "user", "content": "hi"}],
        )
    )
    run = ActiveRun(built=built, step_id=STEP, system_prompt="")
    claude.runs[conversation] = run

    return run


def call(server, method, params=None, token=None):
    """One JSON-RPC request to the endpoint, as Claude Code sends it. Returns the HTTP response."""

    async def send():
        async with server.session_manager.run():
            transport = httpx.ASGITransport(app=server.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                headers = dict(HEADERS)
                if token is not None:
                    headers["authorization"] = f"Bearer {token}"
                body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}

                return await client.post("/", headers=headers, content=json.dumps(body))

    return asyncio.run(send())


def call_tool(server, name, arguments, token=None):
    token = token if token is not None else make_token(SECRET, CONVERSATION)
    response = call(server, "tools/call", {"name": name, "arguments": arguments}, token)
    assert response.status_code == 200  # noqa: PLR2004
    return response.json()["result"]


def test_a_token_is_for_one_conversation_and_cannot_be_forged():
    token = make_token(SECRET, CONVERSATION)

    assert conversation_of(SECRET, token) == CONVERSATION
    assert conversation_of("another-secret", token) is None
    assert conversation_of(SECRET, token[:-1] + "0") is None
    assert conversation_of(SECRET, "99999999." + token.split(".")[1]) is None
    assert conversation_of("", make_token("", CONVERSATION)) is None


def test_the_agent_lists_every_tool_of_the_chat():
    server, _, _ = make_server()

    response = call(server, "tools/list", token=make_token(SECRET, CONVERSATION))

    names = {tool["name"] for tool in response.json()["result"]["tools"]}
    assert names == {"calculator", "current_time", "create_file", "ask_user"}


def test_a_tool_call_during_an_active_run_emits_the_events_and_gives_the_result():
    server, claude, builder = make_server()
    events = Events()
    start_run(claude, builder, events)

    result = call_tool(server, "calculator", {"expression": "6 * 7"})

    assert result["isError"] is False
    assert "42" in result["content"][0]["text"]
    assert events.of(EventType.TOOL_CALL) == [
        {"step_id": STEP, "tool": "calculator", "args": {"expression": "6 * 7"}}
    ]
    assert events.of(EventType.TOOL_RESULT)[0]["tool"] == "calculator"
    assert events.of(EventType.TOOL_RESULT)[0]["ok"] is True


def test_a_call_with_no_active_run_is_refused():
    server, _, _ = make_server()

    result = call_tool(server, "calculator", {"expression": "1 + 1"})

    assert result["isError"] is True
    assert "No chat message is being answered" in result["content"][0]["text"]


def test_a_run_of_another_conversation_is_not_used():
    server, claude, builder = make_server()
    events = Events()
    start_run(claude, builder, events, conversation="99999999-2222-3333-4444-555555555555")

    result = call_tool(server, "calculator", {"expression": "1 + 1"})

    assert result["isError"] is True
    assert events.items == []


def test_a_wrong_or_missing_token_is_refused_before_any_tool_runs():
    server, claude, builder = make_server()
    events = Events()
    start_run(claude, builder, events)
    params = {"name": "calculator", "arguments": {"expression": "1 + 1"}}

    forged = call(server, "tools/call", params, token=make_token("another-secret", CONVERSATION))
    # a server runs once: the second request goes to another one that shares the run
    second_server = make_server()[0]
    missing = call(second_server, "tools/call", params)

    assert forged.status_code == 401  # noqa: PLR2004
    assert missing.status_code == 401  # noqa: PLR2004
    assert events.items == []


def test_a_tool_the_run_does_not_have_is_refused_with_a_reason():
    server, claude, builder = make_server(chat_tools="calculator,read_artifact")
    start_run(claude, builder, Events())

    result = call_tool(server, "read_artifact", {"id": "a"})

    assert result["isError"] is True
    assert "not available for this message" in result["content"][0]["text"]


def test_ask_user_shows_the_question_and_ends_the_turn():
    server, claude, builder = make_server()
    events = Events()
    run = start_run(claude, builder, events)

    result = call_tool(
        server,
        "ask_user",
        {"question": "Which one?", "options": ["A", "B"]},
    )

    assert result["isError"] is False
    assert "Stop here and wait for their answer" in result["content"][0]["text"]
    assert run.ended_turn is True
    assert events.of(EventType.QUESTION) == [
        {"step_id": STEP, "question": "Which one?", "options": ["A", "B"]}
    ]


def test_a_file_the_agent_creates_reaches_the_user(monkeypatch):
    uploads = []

    class Files(FileContentService):
        def __init__(self, settings):
            pass

        async def upload(self, data, **fields):
            uploads.append(fields["name"])

    monkeypatch.setattr(tools_module, "FileContentService", Files)
    server, claude, builder = make_server()
    events = Events()
    start_run(claude, builder, events)

    result = call_tool(server, "create_file", {"file_name": "notes.md", "content": "# Notes"})

    assert result["isError"] is False
    assert len(uploads) == 1
    ready = events.of(EventType.FILE_READY)
    assert ready[0]["file_name"] == "notes.md"
    assert ready[0]["step_id"] == STEP
