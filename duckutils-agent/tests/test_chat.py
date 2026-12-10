"""Chat: the reply streams as it is written, and no message text is stored."""

import asyncio
import json
import uuid
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from src.agents.chat.models import ChatPayload
from src.agents.common.deps import AppDeps
from src.api import deps as api_deps
from src.api.routes import conversations
from src.api.schemas import ChatRequest
from src.llm.catalog import ModelCatalog, ModelInfo
from src.llm.providers.free_claude_code import FreeClaudeCodeProvider
from src.llm.types import ChatCompletionRequest, ChatMessage, ModelConfig, ModelProvider
from src.models import JobStatus
from src.services.chat import run_service as run_module
from src.services.chat.reply_service import ChatReplyService
from src.services.chat.run_service import ChatRunService
from src.services.chat_service import ChatService

SECRET = "my secret question"
HISTORY = [
    {"role": "user", "content": "hello"},
    {"role": "assistant", "content": "hi"},
    {"role": "user", "content": SECRET},
]


def model(model_id="m1"):
    return ModelInfo(
        id=model_id,
        name=f"name-{model_id}",
        provider="free_claude_code",
        api_key=SecretStr("k"),
    )


class FakeProvider:
    def __init__(self, pieces=("Hel", "lo"), title='"A title."\nmore', fail=False):
        self.pieces, self.title, self.fail = pieces, title, fail
        self.requests = []

    async def stream_text(self, request):
        self.requests.append(request)
        for piece in self.pieces:
            yield {"text": piece}
        if self.fail:
            raise RuntimeError("model is down")
        yield {"finish_reason": "stop"}

    async def chat_completion(self, request):
        self.requests.append(request)
        message = {"message": {"content": self.title}}
        return SimpleNamespace(choices=[message])


class FakeLLM:
    def __init__(self, provider, models=None):
        self.provider = provider
        self.catalog = ModelCatalog(additional_models=models or [model("m1"), model("m2")])

    async def get(self, info):
        self.used = info
        return self.provider


class Recorder:
    def __init__(self):
        self.started = None
        self.finished = []
        self.steps = []

    async def finish(self, status, result=None, error=None):
        self.finished.append((status, result, error))

    async def step_started(self, step_id):
        self.steps.append(step_id)

    async def step_finished(self, step_id, status, error=None):
        pass


def make_service(monkeypatch, provider, recorder):
    async def start(*args):
        recorder.started = args
        return recorder

    monkeypatch.setattr(run_module.JobRecorder, "start", start)
    deps = AppDeps(settings=SimpleNamespace(), llm=FakeLLM(provider))
    return ChatRunService(deps, SimpleNamespace())


async def read(service, run_id, payload, user_id="alice"):
    events = await service.start(user_id, run_id, payload)
    return [chunk async for chunk in service.sse(events, run_id)]


def names(chunks):
    return [c.split("\n")[0].removeprefix("event: ") for c in chunks]


def test_the_reply_streams_as_deltas_then_completes(monkeypatch):
    recorder = Recorder()
    service = make_service(monkeypatch, FakeProvider(), recorder)
    run_id = uuid.uuid4()

    chunks = asyncio.run(read(service, run_id, {"messages": HISTORY, "model_id": None}))

    assert names(chunks) == ["started", "delta", "delta", "completed"]
    assert json.loads(chunks[1].split("data: ")[1]) == {"text": "Hel"}
    assert json.loads(chunks[3].split("data: ")[1]) == {
        "run_id": str(run_id),
        "finish_reason": "stop",
    }
    assert recorder.finished[0][0] == JobStatus.COMPLETED


def test_no_message_text_reaches_the_run_record(monkeypatch):
    recorder = Recorder()
    service = make_service(monkeypatch, FakeProvider(), recorder)

    asyncio.run(read(service, uuid.uuid4(), {"messages": HISTORY, "model_id": "m2"}))

    stored = json.dumps([recorder.started[3:], recorder.finished, recorder.steps])
    assert SECRET not in stored
    assert "Hel" not in stored
    assert recorder.started[3] == "alice"
    assert recorder.started[4] == {
        "model_id": "m2",
        "message_count": 3,
    }
    assert recorder.finished[0][1] == {
        "finish_reason": "stop",
        "reply_characters": 5,
    }


def test_the_history_and_the_model_reach_the_llm(monkeypatch):
    provider = FakeProvider()
    service = make_service(monkeypatch, provider, Recorder())

    asyncio.run(read(service, uuid.uuid4(), {"messages": HISTORY, "model_id": "m2"}))

    request = provider.requests[0]
    assert request.model == "name-m2"
    assert [m.role for m in request.messages] == ["system", "user", "assistant", "user"]
    assert request.messages[-1].content == SECRET


def test_a_failure_ends_with_an_error_event_and_no_completed(monkeypatch):
    recorder = Recorder()
    service = make_service(monkeypatch, FakeProvider(fail=True), recorder)

    chunks = asyncio.run(read(service, uuid.uuid4(), {"messages": HISTORY, "model_id": None}))

    assert names(chunks) == ["started", "delta", "delta", "error"]
    assert "model is down" in chunks[-1]
    assert recorder.finished[0][0] == JobStatus.FAILED


def test_closing_the_stream_stops_the_run(monkeypatch):
    recorder = Recorder()

    class Slow(FakeProvider):
        async def stream_text(self, request):
            yield {"text": "a"}
            await asyncio.sleep(60)

    service = make_service(monkeypatch, Slow(), recorder)

    async def scenario():
        run_id = uuid.uuid4()
        events = await service.start("alice", run_id, {"messages": HISTORY, "model_id": None})
        stream = service.sse(events, run_id)
        await anext(stream)  # started
        await anext(stream)  # first delta
        await stream.aclose()
        assert not service._runs

    asyncio.run(scenario())
    assert recorder.finished == [(JobStatus.CANCELLED, None, None)]


def test_the_same_run_cannot_start_twice_and_an_unknown_model_is_refused(monkeypatch):
    service = make_service(monkeypatch, FakeProvider(), Recorder())
    run_id = uuid.uuid4()

    async def scenario():
        await service.start("alice", run_id, {"messages": HISTORY, "model_id": None})
        with pytest.raises(ValueError, match="Run in progress"):
            await service.start("alice", run_id, {"messages": HISTORY, "model_id": None})
        with pytest.raises(ValueError, match="nope"):
            await service.start("alice", uuid.uuid4(), {"messages": HISTORY, "model_id": "nope"})
        await service.shutdown()

    asyncio.run(scenario())


def test_the_title_is_cleaned():
    replies = ChatReplyService(FakeLLM(FakeProvider(title='"Trip to Hue."\nextra line')))
    assert asyncio.run(replies.title("plan a trip", None)) == "Trip to Hue"


def test_models_mark_the_default():
    replies = ChatReplyService(FakeLLM(FakeProvider()))
    result = asyncio.run(replies.models())
    assert result["default_id"] == "m1"
    assert [(m["id"], m["is_default"]) for m in result["models"]] == [("m1", True), ("m2", False)]
    assert "api_key" not in json.dumps(result)


def test_the_payload_must_end_with_a_user_message():
    with pytest.raises(ValidationError):
        ChatPayload(messages=[{"role": "assistant", "content": "x"}])
    with pytest.raises(ValidationError):
        ChatPayload(messages=[{"role": "system", "content": "x"}])
    with pytest.raises(ValidationError):
        ChatPayload(messages=[])


def test_chat_service_refuses_the_chat_workflow():
    service = ChatService(
        graph=None, settings=SimpleNamespace(), records=object(), backend=object()
    )
    request = ChatRequest(workflow="chat", payload={})
    with pytest.raises(ValueError, match="conversations/stream"):
        asyncio.run(service.start("alice", request))


def test_the_provider_streams_text_through_v1_messages():
    sse = "\n".join(
        [
            'data: {"type":"message_start"}',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"!"}}',
            'data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}',
            'data: {"type":"message_stop"}',
            "",
        ]
    )
    bodies = []

    def handler(request):
        bodies.append(json.loads(request.content))
        if len(bodies) == 1:
            return httpx.Response(400, text="temperature is not supported")
        return httpx.Response(200, text=sse)

    provider = FreeClaudeCodeProvider(
        ModelConfig(provider=ModelProvider.FREE_CLAUDE_CODE, model="x", api_key="k")
    )
    provider._client = httpx.AsyncClient(
        base_url="http://fcc", transport=httpx.MockTransport(handler)
    )
    request = ChatCompletionRequest(
        model="x",
        messages=[ChatMessage(role="system", content="S"), ChatMessage(role="user", content="U")],
    )

    async def collect():
        return [item async for item in provider.stream_text(request)]

    assert asyncio.run(collect()) == [{"text": "Hi"}, {"text": "!"}, {"finish_reason": "length"}]
    assert bodies[0]["system"] == "S"
    assert bodies[0]["stream"] is True
    assert "temperature" not in bodies[1]


def test_routes(monkeypatch):
    recorder = Recorder()
    run_service = make_service(monkeypatch, FakeProvider(), recorder)
    replies = ChatReplyService(FakeLLM(FakeProvider()))
    app = FastAPI()
    app.include_router(conversations.router)
    app.dependency_overrides[api_deps.get_chat_run_service] = lambda: run_service
    app.dependency_overrides[api_deps.get_chat_reply_service] = lambda: replies
    client = TestClient(app)
    run_id = str(uuid.uuid4())

    assert client.get("/chat/models").json()["default_id"] == "m1"
    assert client.post("/chat/conversations/title", json={"first_message": "hi"}).json() == {
        "title": "A title"
    }

    response = client.post(
        "/chat/conversations/stream",
        json={"run_id": run_id, "messages": HISTORY},
        headers={"X-User-Id": "alice"},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert "event: completed" in response.text

    bad_model = client.post(
        "/chat/conversations/stream",
        json={"run_id": str(uuid.uuid4()), "messages": HISTORY, "model_id": "nope"},
    )
    assert bad_model.status_code == 400
    bad_input = client.post("/chat/conversations/stream", json={"run_id": run_id, "messages": []})
    assert bad_input.status_code == 422
