"""The `usage` events of a chat run: the tokens of every model call, added up."""

import asyncio
import json
import uuid

import httpx
import pytest
from langchain_core.messages import AIMessageChunk

from src.agents.common.retry import invoke_model, stream_model
from src.llm.providers.free_claude_code import FreeClaudeCodeProvider
from src.llm.types import ChatCompletionRequest, ChatMessage, ModelConfig, ModelProvider
from src.llm.usage import metered
from src.services.chat import chat_tools, reply_service, review_service
from tests.test_code_mode import Model, call, drive, make_service, payload


def used(input_tokens, output_tokens, content="Done.", **fields):
    return AIMessageChunk(
        content=content,
        usage_metadata={
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "total_tokens": input_tokens + output_tokens,
        },
        **fields,
    )


def calls(name, input_tokens, output_tokens, **args):
    return used(input_tokens, output_tokens, "", tool_calls=call(name, **args).tool_calls)


def total(input_tokens, output_tokens):
    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
    }


def usage(events):
    return [data for name, data in events if name == "usage"]


async def no_cli(run_id, data):
    pass


def test_a_code_run_reports_the_total_after_every_model_call(monkeypatch):
    model = Model(calls("calculator", 100, 10, expression="1+1"), used(200, 20))
    service = make_service(monkeypatch, model)

    events = asyncio.run(drive(service, no_cli))

    assert usage(events) == [total(100, 10), total(300, 30)]
    assert [name for name, _ in events][-1] == "completed"


def test_each_run_counts_only_its_own_calls(monkeypatch):
    service = make_service(monkeypatch, Model(used(7, 3), used(7, 3)))

    for _ in range(2):
        assert usage(asyncio.run(drive(service, no_cli))) == [total(7, 3)]


def test_a_failed_run_has_reported_what_it_used(monkeypatch):
    model = Model(calls("calculator", 100, 10, expression="1+1"), RuntimeError("model is down"))
    service = make_service(monkeypatch, model)

    events = asyncio.run(drive(service, no_cli))

    assert usage(events) == [total(100, 10)]
    assert events[-1][0] == "error"


def test_a_cancelled_run_has_reported_what_it_used(monkeypatch):
    class Hanging(Model):
        async def astream(self, messages):
            if not self.replies:
                await asyncio.sleep(60)
            yield self.replies.pop(0)

    service = make_service(monkeypatch, Hanging(calls("calculator", 100, 10, expression="1+1")))

    async def scenario():
        run_id = uuid.uuid4()
        queue = await service.start("alice", run_id, payload())
        events = []
        while not events or events[-1][0] != "tool_result":
            events.append(await queue.get())
        assert await service.cancel("alice", str(run_id))
        return events

    assert usage(asyncio.run(scenario())) == [total(100, 10)]


def test_the_total_has_the_subagents_and_the_reviewer(monkeypatch):
    model = Model(
        calls("ask_expert", 100, 10, role="historian", question="When was it?"),
        used(50, 5, "In 1066."),  # the expert
        used(200, 20, "A long answer. " * 40),
        used(300, 30, "NOTE: fine"),  # the reviewer
    )
    service = make_service(
        monkeypatch,
        model,
        chat_tool_names=["ask_expert"],
        chat_max_specialists=2,
        chat_max_tool_rounds=4,
        chat_review_enabled=True,
        chat_review_timeout_seconds=30,
    )
    monkeypatch.setattr(reply_service, "get_llm", lambda *args, **kwargs: model)
    monkeypatch.setattr(chat_tools, "get_llm", lambda *args, **kwargs: model)
    monkeypatch.setattr(review_service, "get_llm", lambda *args, **kwargs: model)

    events = asyncio.run(drive(service, no_cli, tools=[]))

    assert usage(events) == [total(100, 10), total(150, 15), total(350, 35), total(650, 65)]


def test_a_stream_that_breaks_after_its_usage_is_counted():
    class Broken:
        async def astream(self, messages):
            yield used(10, 2, "Hi")
            raise RuntimeError("broke off")

    async def scenario(reports):
        with metered(reports.append):
            with pytest.raises(RuntimeError):
                await stream_model(Broken(), [], lambda chunk: True)

    reports = []
    asyncio.run(scenario(reports))
    assert reports == [total(10, 2)]


def test_calls_that_run_at_once_add_to_one_total():
    async def scenario(reports):
        with metered(reports.append):
            model = Model(used(1, 1), used(2, 2))
            await asyncio.gather(invoke_model(model, []), invoke_model(model, []))

    reports = []
    asyncio.run(scenario(reports))
    assert reports[-1] == total(3, 3)


def provider(handler):
    fcc = FreeClaudeCodeProvider(ModelConfig(provider=ModelProvider.FREE_CLAUDE_CODE, model="x", api_key="k"))
    fcc._client = httpx.AsyncClient(base_url="http://fcc", transport=httpx.MockTransport(handler))
    return fcc


def test_the_provider_calls_are_counted():
    events = [
        {"type": "message_start", "message": {"usage": {"input_tokens": 40, "output_tokens": 1}}},
        {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Hi"}},
        {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 8}},
        {"type": "message_stop"},
    ]
    sse = "".join(f"data: {json.dumps(event)}\n\n" for event in events)
    chat = {"choices": [], "usage": {"prompt_tokens": 5, "completion_tokens": 6, "total_tokens": 11}}

    def handler(request):
        if request.url.path == "/v1/messages":
            return httpx.Response(200, text=sse)
        return httpx.Response(200, json=chat)

    message = [ChatMessage(role="user", content="U")]
    plain = ChatCompletionRequest(model="x", messages=message)
    with_tools = ChatCompletionRequest(model="x", messages=message, tools=[{"type": "function"}])

    async def scenario(reports):
        fcc = provider(handler)
        with metered(reports.append):
            [item async for item in fcc.stream_text(plain)]  # the reply of a model without tools
            await fcc.chat_completion(plain)  # the PDF translator
            await fcc.chat_completion(with_tools)

    reports = []
    asyncio.run(scenario(reports))
    assert reports == [total(40, 8), total(80, 16), total(85, 22)]
