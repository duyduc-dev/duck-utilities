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
from src.agents.chat.prompts.system import SYSTEM_PROMPT
from src.agents.common.deps import AppDeps
from src.api import deps as api_deps
from src.api.routes import conversations
from src.api.schemas import ChatRequest
from src.core.config import get_settings
from src.llm.catalog import ModelCatalog, ModelInfo
from src.llm.fcc_admin import FccAdminClient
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
    def __init__(self, pieces=("Hel", "lo"), title='"A title."\nmore', fail=False, reasoning=None):
        self.pieces, self.title, self.fail, self.reasoning = pieces, title, fail, reasoning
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
        if self.reasoning is not None:
            message["message"]["reasoning_content"] = self.reasoning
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
    deps = AppDeps(
        settings=SimpleNamespace(chat_tool_names=[], tool_timeout_seconds=30, chat_review_enabled=False),
        llm=FakeLLM(provider),
    )
    return ChatRunService(deps, SimpleNamespace(tool_timeout_seconds=30))


async def read(service, run_id, payload, user_id="alice"):
    events = await service.start(user_id, run_id, payload)
    return [chunk async for chunk in service.sse(events, run_id, payload)]


def names(chunks):
    return [c.split("\n")[0].removeprefix("event: ") for c in chunks]


def test_the_reply_streams_as_deltas_then_completes(monkeypatch):
    recorder = Recorder()
    service = make_service(monkeypatch, FakeProvider(), recorder)
    run_id = uuid.uuid4()

    chunks = asyncio.run(read(service, run_id, {"messages": HISTORY, "model_id": None}))

    assert names(chunks) == ["message_started", "delta", "delta", "completed"]
    # message_started event has userMessage and assistantMessageId
    msg_started = json.loads(chunks[0].split("data: ")[1])
    assert "userMessage" in msg_started
    assert "assistantMessageId" in msg_started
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

    assert names(chunks) == ["message_started", "delta", "delta", "error"]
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
        payload = {"messages": HISTORY, "model_id": None}
        events = await service.start("alice", run_id, payload)
        stream = service.sse(events, run_id, payload)
        await anext(stream)  # message_started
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


def test_the_title_leaves_room_for_reasoning():
    provider = FakeProvider()
    asyncio.run(ChatReplyService(FakeLLM(provider)).title("plan a trip", None))
    assert provider.requests[0].max_tokens == 1000


def test_an_empty_title_falls_back_to_the_reasoning_if_shown():
    shown = FakeProvider(title="", reasoning="Ticket System Database Design\nmore thinking")
    assert asyncio.run(ChatReplyService(FakeLLM(shown)).title("db for tickets", None)) == "Ticket System Database Design"
    hidden = FakeProvider(title="")
    assert asyncio.run(ChatReplyService(FakeLLM(hidden)).title("db for tickets", None)) == ""


def test_the_system_prompt_sets_the_identity_and_leads_the_request():
    assert "DuckAI Assistant" in SYSTEM_PROMPT
    assert "I don't share details about the underlying model" in SYSTEM_PROMPT
    # the rule is about the assistant itself: other AI products can be discussed
    assert "applies only to questions about YOU" in SYSTEM_PROMPT
    assert "you are an AI" in SYSTEM_PROMPT
    provider = FakeProvider()

    async def run():
        return [item async for item in ChatReplyService(FakeLLM(provider)).stream(HISTORY, None)]

    asyncio.run(run())
    first = provider.requests[0].messages[0]
    assert first.role == "system"
    # the fixed prompt first, today's date last
    assert first.content.startswith(SYSTEM_PROMPT)
    assert "Today is " in first.content.splitlines()[-1]
    assert "Today is " in first.content


def fcc_catalog(monkeypatch, set_keys):
    """The catalog of the settings, with `set_keys` (a set, changeable) as what fcc has set."""
    for name in ("llm_fallback_provider", "llm_fallback_model", "llm_fallback_api_key"):
        monkeypatch.setattr(get_settings(), name, None)

    async def read(self):
        return set(set_keys)

    monkeypatch.setattr(FccAdminClient, "set_model_keys", read)
    return ModelCatalog.from_settings()


def test_the_user_picks_from_the_models_fcc_has_set(monkeypatch):
    llm = FakeLLM(FakeProvider())
    llm.catalog = fcc_catalog(monkeypatch, {"MODEL_FABLE", "MODEL_OPUS", "MODEL_HAIKU"})

    result = asyncio.run(ChatReplyService(llm).models())

    assert result["default_id"] == "duckutils-sonnet"
    assert [(m["id"], m["name"], m["display_name"], m["provider"]) for m in result["models"]] == [
        ("duckutils-fable", "duckutils-fable", "Duck Max", ""),
        ("duckutils-opus", "duckutils-opus", "Duck Pro", ""),
        ("duckutils-sonnet", "duckutils-sonnet", "Duck", ""),
        ("duckutils-haiku", "duckutils-haiku", "Duck Mini", ""),
    ]
    # Duck is the default although it is not the first
    assert [m["id"] for m in result["models"] if m["is_default"]] == ["duckutils-sonnet"]
    assert [m["description"] for m in result["models"]] == [
        "Strongest · hardest problems and deep analysis",
        "Very strong · complex tasks, code and long documents",
        "Balanced · everyday questions and study",
        "Light and fast · quick, simple questions",
    ]
    assert asyncio.run(llm.catalog.resolve()).id == "duckutils-sonnet"
    assert asyncio.run(llm.catalog.for_run()).get().id == "duckutils-sonnet"
    assert asyncio.run(llm.catalog.resolve("duckutils-opus")).id == "duckutils-opus"


def test_a_model_fcc_has_not_set_is_not_offered_and_a_stored_id_of_it_means_the_default(monkeypatch):
    catalog = fcc_catalog(monkeypatch, {"MODEL_OPUS"})

    assert [m.id for m in asyncio.run(catalog.models())] == ["duckutils-opus", "duckutils-sonnet"]
    for stored in ("duckutils-haiku", "free-claude-code-default"):
        assert asyncio.run(catalog.resolve(stored)).id == "duckutils-sonnet"
        assert asyncio.run(catalog.for_run(stored)).get().id == "duckutils-sonnet"
    for unknown in (catalog.resolve("nope"), catalog.for_run("nope")):
        with pytest.raises(ValueError):
            asyncio.run(unknown)


def test_the_model_list_is_read_again_after_a_minute(monkeypatch):
    set_keys, now = set(), [1000.0]
    catalog = fcc_catalog(monkeypatch, set_keys)
    monkeypatch.setattr("src.llm.catalog.time.monotonic", lambda: now[0])

    async def ids():
        return [m.id for m in await catalog.models()]

    assert asyncio.run(ids()) == ["duckutils-sonnet"]
    set_keys.add("MODEL_HAIKU")
    now[0] += 59
    assert asyncio.run(ids()) == ["duckutils-sonnet"]
    now[0] += 2
    assert asyncio.run(ids()) == ["duckutils-sonnet", "duckutils-haiku"]


def fcc_admin(handler):
    return FccAdminClient("http://fcc:9001/", transport=httpx.MockTransport(handler))


def test_only_the_model_overrides_with_a_value_are_read_from_the_fcc_config():
    def handler(request):
        assert str(request.url) == "http://fcc:9001/admin/api/config"
        fields = [
            {"key": "MODEL_OPUS", "value": "a/real-model"},
            {"key": "MODEL_FABLE", "value": "  "},
            {"key": "MODEL_HAIKU", "value": None},
            {"key": "SOME_API_KEY", "value": "secret"},
        ]
        return httpx.Response(200, json={"fields": fields})

    assert asyncio.run(fcc_admin(handler).set_model_keys()) == {"MODEL_OPUS"}


def unreachable(request):
    raise httpx.ConnectTimeout("no answer", request=request)


@pytest.mark.parametrize(
    "handler",
    [
        unreachable,
        lambda request: httpx.Response(500, json={"fields": []}),
        lambda request: httpx.Response(200, text="<html>"),
        lambda request: httpx.Response(200, json={"fields": None}),
        lambda request: httpx.Response(200, json=["junk"]),
    ],
)
def test_an_fcc_config_that_cannot_be_read_offers_no_override(handler, caplog):
    assert asyncio.run(fcc_admin(handler).set_model_keys()) == set()
    assert "Cannot read the free-claude-code config" in caplog.text


def test_models_mark_the_default():
    replies = ChatReplyService(FakeLLM(FakeProvider()))
    result = asyncio.run(replies.models())
    assert result["default_id"] == "m1"
    assert [(m["id"], m["is_default"]) for m in result["models"]] == [("m1", True), ("m2", False)]
    assert [m["description"] for m in result["models"]] == ["", ""]  # only our own models have one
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
    # a first message of only files is titled from the file names; with neither it is refused
    assert client.post(
        "/chat/conversations/title", json={"first_message": "", "attachment_names": ["plan.pdf"]}
    ).json() == {"title": "A title"}
    assert client.post("/chat/conversations/title", json={"first_message": ""}).status_code == 422

    response = client.post(
        "/chat/conversations/stream",
        json={"run_id": run_id, "messages": HISTORY},
        headers={"X-User-Id": "alice"},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert "event: message_started" in response.text
    assert "event: completed" in response.text

    bad_model = client.post(
        "/chat/conversations/stream",
        json={"run_id": str(uuid.uuid4()), "messages": HISTORY, "model_id": "nope"},
    )
    assert bad_model.status_code == 400
    bad_input = client.post("/chat/conversations/stream", json={"run_id": run_id, "messages": []})
    assert bad_input.status_code == 422


def test_the_reply_stream_never_carries_a_title(monkeypatch):
    """The backend owns conversation titles: a new conversation gets no title event."""
    service = make_service(monkeypatch, FakeProvider(), Recorder())
    payload = {"messages": [{"role": "user", "content": "hello"}], "model_id": None}
    chunks = asyncio.run(read(service, uuid.uuid4(), payload))

    assert names(chunks) == ["message_started", "delta", "delta", "completed"]
