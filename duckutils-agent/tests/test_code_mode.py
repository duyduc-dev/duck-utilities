"""CLI coding mode: tools the caller runs on the user's machine, with a fake model."""

import asyncio
import json
import uuid
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessageChunk, ToolMessage
from pydantic import SecretStr, ValidationError

from src.agents.chat.models import ChatPayload
from src.agents.common.deps import AppDeps
from src.api import deps as api_deps
from src.api.router import api_router
from src.api.routes import conversations
from src.llm.catalog import ModelCatalog, ModelInfo
from src.services.chat import code_reply_service
from src.services.chat import run_service as run_module
from src.services.chat.run_service import ChatRunService

ALL_CLIENT_TOOLS = ["read_file", "list_files", "edit_file", "run_command"]
SOURCE = "PRIVATE_SOURCE_CODE = 1"


class Model:
    """Gives the scripted replies in order. An exception in the script is raised."""

    def __init__(self, *replies):
        self.replies, self.seen, self.tool_names = list(replies), [], []

    def bind_tools(self, tools):
        self.tool_names = [tool.name for tool in tools]
        return self

    async def astream(self, messages):
        self.seen = list(messages)
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        yield reply

    async def ainvoke(self, messages):
        return self.replies.pop(0)


class Recorder:
    def __init__(self):
        self.finished = []

    async def finish(self, status, result=None, error=None):
        self.finished.append((status, result, error))

    async def step_started(self, step_id):
        pass

    async def step_finished(self, step_id, status, error=None):
        pass


def call(name, call_id="t1", **args):
    tool_call = {
        "name": name,
        "args": args,
        "id": call_id,
    }
    return AIMessageChunk(content="", tool_calls=[tool_call])


def answer(text="Done."):
    return AIMessageChunk(content=text)


def make_service(monkeypatch, model, *, supports_tools=True, **overrides):
    recorder = Recorder()

    async def start(*args):
        return recorder

    monkeypatch.setattr(run_module.JobRecorder, "start", start)
    monkeypatch.setattr(code_reply_service, "get_llm", lambda *args, **kwargs: model)
    settings = SimpleNamespace(
        **{
            "chat_tool_names": ["calculator", "web_search", "fetch_url", "generate_image"],
            "tool_timeout_seconds": 30,
            "client_tool_timeout_seconds": 5,
            "code_max_tool_rounds": 5,
            "chat_thinking_budget_tokens": 0,
            "browser_tools_enabled": False,
            **overrides,
        }
    )
    info = ModelInfo(
        id="m1",
        name="name-m1",
        provider="free_claude_code",
        api_key=SecretStr("k"),
        supports_tools=supports_tools,
    )
    llm = SimpleNamespace(catalog=ModelCatalog(additional_models=[info]))
    service = ChatRunService(AppDeps(settings=settings, llm=llm), settings)
    service.recorder = recorder
    return service


def payload(tools=ALL_CLIENT_TOOLS):
    return ChatPayload(
        messages=[
            {
                "role": "user",
                "content": "fix it",
            }
        ],
        client_tools=tools,
    ).model_dump()


async def drive(service, respond, *, tools=ALL_CLIENT_TOOLS):
    """Run to the end; `respond(run_id, data)` stands for the CLI. Gives all the events."""
    run_id = uuid.uuid4()
    queue = await service.start("alice", run_id, payload(tools))
    events = []
    while (item := await asyncio.wait_for(queue.get(), 10)) is not None:
        events.append(item)
        if item[0] == "client_tool_call":
            await respond(str(run_id), item[1])
    return events


def answering(service, status="ok", content=SOURCE):
    async def respond(run_id, data):
        assert service.submit_tool_result("alice", run_id, data["callId"], status, content) == "accepted"

    return respond


def tool_messages(model):
    return [m.content for m in model.seen if isinstance(m, ToolMessage)]


def test_the_reply_waits_for_the_cli_and_goes_on_with_its_result(monkeypatch):
    model = Model(call("read_file", path="a.py"), answer())
    service = make_service(monkeypatch, model)

    events = asyncio.run(drive(service, answering(service)))

    request = next(data for name, data in events if name == "client_tool_call")
    assert request["tool"] == "read_file"
    # the defaults are filled in
    assert request["args"] == {
        "path": "a.py",
        "offset": 1,
        "limit": 400,
    }
    assert request["timeoutSeconds"] == 5 and request["callId"]
    assert tool_messages(model) == [SOURCE]
    assert [name for name, _ in events] == [
        "tool_call", "client_tool_call", "tool_result", "delta", "completed",
    ]
    assert SOURCE not in str(service.recorder.finished)  # the run record holds counts only
    assert service._brokers == {}


def test_only_the_requested_and_safe_tools_are_offered(monkeypatch):
    model = Model(answer())
    service = make_service(monkeypatch, model)

    asyncio.run(drive(service, answering(service), tools=["read_file"]))

    assert model.tool_names == ["calculator", "read_file"]  # no web, no image generation


@pytest.mark.parametrize(
    ("status", "told"), [("denied", "The user denied"), ("error", "The tool failed")]
)
def test_a_refusal_or_failure_reaches_the_model_and_is_not_logged(monkeypatch, status, told):
    logged = []
    monkeypatch.setattr(
        "src.agents.common.tool_loop.logger.warning", lambda *a, **k: logged.append(k)
    )
    model = Model(call("run_command", command="make"), answer())
    service = make_service(monkeypatch, model)

    events = asyncio.run(drive(service, answering(service, status, SOURCE)))

    assert tool_messages(model)[0].startswith(told)
    assert next(data for name, data in events if name == "tool_result")["ok"] is False
    assert logged == []


def test_an_empty_result_is_accepted(monkeypatch):
    model = Model(call("read_file", path="empty.txt"), answer())
    service = make_service(monkeypatch, model)

    asyncio.run(drive(service, answering(service, content="")))

    assert tool_messages(model) == ["(no output)"]


def test_a_call_takes_one_result_from_its_own_user_and_run(monkeypatch):
    service = make_service(monkeypatch, Model(call("list_files"), answer()))
    outcomes = []

    async def respond(run_id, data):
        call_id = data["callId"]
        for user, run, cid in (
            ("bob", run_id, call_id),
            ("alice", str(uuid.uuid4()), call_id),
            ("alice", run_id, "nope"),
            ("alice", run_id, call_id),
            ("alice", run_id, call_id),
            ("bob", run_id, call_id),
        ):
            outcomes.append(service.submit_tool_result(user, run, cid, "ok", "x"))

    asyncio.run(drive(service, respond))

    assert outcomes == ["unknown", "unknown", "unknown", "accepted", "answered", "unknown"]


def test_no_answer_in_time_ends_the_call_and_a_late_result_is_refused(monkeypatch):
    model = Model(call("run_command", command="make"), answer("It timed out."))
    service = make_service(monkeypatch, model, client_tool_timeout_seconds=0.05)
    late = []

    async def respond(run_id, data):
        await asyncio.sleep(0.2)
        late.append(service.submit_tool_result("alice", run_id, data["callId"], "ok", "x"))

    asyncio.run(drive(service, respond))

    assert "check before you do it again" in tool_messages(model)[0]
    assert late == ["unknown"]


def test_stopping_the_run_drops_the_waiting_call(monkeypatch):
    service = make_service(monkeypatch, Model(call("list_files")))

    async def run():
        run_id = uuid.uuid4()
        queue = await service.start("alice", run_id, payload())
        while (item := await queue.get())[0] != "client_tool_call":
            pass
        broker = service._brokers[str(run_id)]
        await service.cancel("alice", str(run_id))
        return broker, service.submit_tool_result("alice", str(run_id), item[1]["callId"], "ok", "x")

    broker, late = asyncio.run(run())

    assert late == "unknown"
    assert broker._pending == {} and service._brokers == {}


def test_the_reply_is_not_run_again_after_a_client_call(monkeypatch):
    command = call("run_command", command="make")
    model = Model(command, RuntimeError("thinking not supported"))
    service = make_service(monkeypatch, model, chat_thinking_budget_tokens=1000)

    events = asyncio.run(drive(service, answering(service)))

    assert [name for name, _ in events].count("client_tool_call") == 1
    assert events[-1][0] == "error"


def test_refused_thinking_before_any_call_is_tried_without(monkeypatch):
    model = Model(RuntimeError("thinking not supported"), answer())
    service = make_service(monkeypatch, model, chat_thinking_budget_tokens=1000)

    events = asyncio.run(drive(service, answering(service)))

    assert events[-1][0] == "completed"


def test_the_answer_forced_by_the_round_limit_is_streamed(monkeypatch):
    model = Model(call("list_files"), answer("Out of rounds."))
    service = make_service(monkeypatch, model, code_max_tool_rounds=1)

    events = asyncio.run(drive(service, answering(service)))

    assert ("delta", {"text": "Out of rounds."}) in events


def test_coding_mode_needs_a_user_and_a_model_with_tools(monkeypatch):
    no_user = make_service(monkeypatch, Model())
    with pytest.raises(ValueError, match="X-User-Id"):
        asyncio.run(no_user.start(None, uuid.uuid4(), payload()))

    no_tools = make_service(monkeypatch, Model(), supports_tools=False)
    with pytest.raises(ValueError, match="cannot call tools"):
        asyncio.run(no_tools.start("alice", uuid.uuid4(), payload()))


def test_unknown_client_tools_are_refused():
    with pytest.raises(ValidationError):
        payload(["read_file", "fetch_url"])


def test_the_tool_results_endpoint(monkeypatch):
    seen = []
    outcomes = iter(["accepted", "answered", "unknown"])

    def submit(*args):
        seen.append(args)
        return next(outcomes)

    app = FastAPI()
    app.include_router(conversations.router)
    app.dependency_overrides[api_deps.get_chat_run_service] = lambda: SimpleNamespace(
        submit_tool_result=submit
    )
    client = TestClient(app)
    run_id = uuid.uuid4()
    url = f"/chat/conversations/{run_id}/tool-results"
    body = {
        "callId": "c1",
        "status": "ok",
        "content": "",
    }
    alice = {"X-User-Id": "alice"}

    assert client.post(url, json=body, headers=alice).status_code == 202
    assert client.post(url, json=body, headers=alice).status_code == 409
    assert client.post(url, json=body, headers=alice).status_code == 404
    assert seen[0] == ("alice", str(run_id), "c1", "ok", "")

    assert client.post(url, json=body).status_code == 400  # no user
    for bad in (
        {
            **body,
            "content": "x" * 100_001,
        },
        {
            **body,
            "status": "done",
        },
        {
            **body,
            "extra": 1,
        },
        {
            "callId": "c1",
            "status": "ok",
        },
    ):
        assert client.post(url, content=json.dumps(bad), headers=alice).status_code == 422
    assert len(seen) == 3


def test_the_endpoint_is_behind_the_api_key(monkeypatch):
    settings = SimpleNamespace(internal_api_key="secret")
    monkeypatch.setattr(api_deps, "get_settings", lambda: settings)
    app = FastAPI()
    app.include_router(api_router)

    response = TestClient(app).post(f"/chat/conversations/{uuid.uuid4()}/tool-results", json={})

    assert response.status_code == 401
