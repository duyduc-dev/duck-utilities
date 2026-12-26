"""Model calls that fail for a passing reason: what is made again, how often, and what is not."""

import asyncio

import anthropic
import httpx2
import pytest
from langchain_anthropic import StreamChunkTimeoutError
from langchain_core.messages import AIMessageChunk, HumanMessage

from src.agents.common import retry
from src.agents.common.llm import get_llm
from src.agents.common.tool_loop import run_tool_loop
from src.core.config import Settings
from src.core.exceptions import ToolFailedError
from src.tools.image.chat_generate_image import ChatGenerateImageTool
from src.tools.registry import get_tools
from src.tools.subagent.chat_ask_expert import ChatAskExpertTool
from src.tools.subagent.chat_ask_illustrator import ChatAskIllustratorTool

REQUEST = httpx2.Request("POST", "http://fcc/v1/messages")


@pytest.fixture(autouse=True)
def no_backoff(monkeypatch):
    monkeypatch.setattr(retry, "BACKOFF_SECONDS", (0, 0))


def status_error(status, error_type="api_error"):
    body = {"type": "error", "error": {"type": error_type, "message": "m"}}
    return anthropic.APIStatusError("m", response=httpx2.Response(status, request=REQUEST), body=body)


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (StreamChunkTimeoutError(120.0), True),
        (anthropic.APIConnectionError(request=REQUEST), True),
        (anthropic.APITimeoutError(request=REQUEST), True),
        (httpx2.RemoteProtocolError("cut"), True),
        *((status_error(status), True) for status in (429, 500, 502, 503, 529)),
        *((status_error(status), False) for status in (400, 401, 403, 404, 413)),
        # an error event inside a stream that started with 200
        (status_error(200, "overloaded_error"), True),
        (status_error(200, "api_error"), True),
        (status_error(200, "authentication_error"), False),
        (status_error(200, "invalid_request_error"), False),
        (ValueError("bug"), False),
    ],
)
def test_only_passing_failures_are_worth_another_call(error, expected):
    assert retry.is_transient(error) is expected


class Model:
    """Each reply is one call: a message, an error, or a list of both, streamed in order."""

    def __init__(self, *replies):
        self.replies, self.calls = list(replies), 0

    def bind_tools(self, tools):
        return self

    async def astream(self, messages):
        self.calls += 1
        reply = self.replies.pop(0)
        for item in reply if isinstance(reply, list) else [reply]:
            if isinstance(item, BaseException):
                raise item
            yield item

    async def ainvoke(self, messages):
        return [chunk async for chunk in self.astream(messages)][0]


def tool_call(name, **args):
    return AIMessageChunk(content="", tool_calls=[{"name": name, "args": args, "id": "1"}])


def run(model, client=True, **options):
    events = []
    emit = lambda type_, **fields: events.append((str(type_), fields))
    config = {"configurable": {"emit": emit} if client else {}}
    answer = asyncio.run(
        run_tool_loop(
            model, [HumanMessage("2 + 3?")], get_tools(["calculator"]), config=config, step_id="s", **options
        )
    )
    return answer, [kind for kind, _ in events]


OVERLOADED = status_error(200, "overloaded_error")
EMPTY = AIMessageChunk(content="")  # the start of a message: nothing for the client


def test_a_call_is_made_up_to_three_times_and_tools_that_ran_are_not_run_again():
    model = Model(
        tool_call("calculator", expression="2 + 3"),
        [EMPTY, OVERLOADED],  # the error comes after the stream started, but nothing was sent
        status_error(529),
        AIMessageChunk(content="It is 5."),
    )
    answer, events = run(model)
    assert answer == "It is 5." and model.calls == 4
    assert events == ["tool_call", "tool_result", "token"]


@pytest.mark.parametrize(("errors", "calls"), [([OVERLOADED] * 3, 3), ([status_error(401)], 1)])
def test_a_call_that_keeps_failing_or_is_wrong_is_raised(errors, calls):
    model = Model(*errors)
    with pytest.raises(anthropic.APIStatusError):
        run(model)
    assert model.calls == calls


@pytest.mark.parametrize(
    "first",
    [AIMessageChunk(content="It is "), AIMessageChunk(content=[{"type": "thinking", "thinking": "hm"}])],
)
def test_nothing_is_retried_once_the_client_has_seen_a_part(first):
    model = Model([first, OVERLOADED])
    with pytest.raises(anthropic.APIStatusError):
        run(model)
    assert model.calls == 1


def test_a_subagent_has_no_client_so_a_part_that_came_does_not_stop_a_retry():
    model = Model([AIMessageChunk(content="It is "), OVERLOADED], AIMessageChunk(content="It is 5."))
    assert run(model, client=False)[0] == "It is 5."


def test_the_forced_final_answer_is_retried_too():
    model = Model(tool_call("calculator", expression="1"), OVERLOADED, AIMessageChunk(content="done"))
    answer, events = run(model, max_iterations=1)
    assert answer == "done"
    assert events == ["tool_call", "tool_result", "token"]  # the client gets it too


def test_the_client_library_does_not_retry_on_top():
    assert get_llm(Settings()).max_retries == 0


def expert(model, **options):
    return ChatAskExpertTool(llm=model, tools=[], tool_timeout=1, max_calls=5, **options)


ASK = {"role": "historian", "question": "When?"}


def test_a_failed_specialist_is_run_once_more():
    model = Model(*[OVERLOADED] * 3, AIMessageChunk(content="1945"))
    assert asyncio.run(expert(model).ainvoke(ASK)) == "1945"


@pytest.mark.parametrize(("errors", "calls"), [([OVERLOADED] * 6, 6), ([status_error(400)], 1)])
def test_a_specialist_that_cannot_answer_says_so_to_the_leader(errors, calls):
    model = Model(*errors)
    with pytest.raises(ToolFailedError, match="Do this part yourself"):
        asyncio.run(expert(model).ainvoke(ASK))
    assert model.calls == calls


def test_one_failed_specialist_leaves_the_others_and_the_reply_alone():
    broken = expert(Model(status_error(400)))
    working = expert(Model(AIMessageChunk(content="1945"))).model_copy(update={"name": "ask_other"})
    leader = Model(
        AIMessageChunk(
            content="",
            tool_calls=[{"name": name, "args": ASK, "id": name} for name in ("ask_expert", "ask_other")],
        ),
        AIMessageChunk(content="Here."),
    )
    events = []
    config = {"configurable": {"emit": lambda type_, **fields: events.append(fields)}}
    answer = asyncio.run(
        run_tool_loop(leader, [HumanMessage("go")], [broken, working], config=config, step_id="s")
    )
    assert answer == "Here."
    assert [(e["ok"], e["result"]) for e in events if "ok" in e] == [
        (False, "This specialist failed, so nothing came back from it. Do this part yourself."),
        (True, "1945"),
    ]


def test_a_specialist_that_takes_too_long_says_so_before_the_tool_times_out():
    class Silent(Model):
        async def astream(self, messages):
            await asyncio.sleep(1)
            yield EMPTY

    with pytest.raises(ToolFailedError):
        asyncio.run(expert(Silent(), deadline_seconds=0.01).ainvoke(ASK))


class Canvas(ChatGenerateImageTool):
    attempts: int = 0

    async def _arun(self, code: str, **options):
        self.attempts += 1
        raise TimeoutError


def test_the_illustrator_retries_its_model_but_never_a_picture_being_drawn():
    canvas = Canvas.model_construct(name="generate_image", attempts=0)
    model = Model(OVERLOADED, tool_call("generate_image", code="<svg xmlns=\"http://www.w3.org/2000/svg\"/>"))
    tool = ChatAskIllustratorTool(llm=model, image_tool=canvas)

    with pytest.raises(ToolFailedError):
        asyncio.run(tool.ainvoke({"subject": "a lake"}))

    assert model.calls == 2 and canvas.attempts == 1 and tool.used is False


STALL = StreamChunkTimeoutError(300.0)


@pytest.mark.parametrize(
    ("errors", "calls"),
    [
        ([STALL, STALL], 2),
        ([httpx2.ReadTimeout("silent"), STALL], 2),  # the same silence, noticed by the HTTP client
        ([anthropic.APITimeoutError(request=REQUEST), STALL], 2),
        ([OVERLOADED, STALL, STALL], 3),  # other failures keep their retries
    ],
)
def test_a_silent_stall_is_retried_only_once(errors, calls):
    for make in (run, lambda model: asyncio.run(retry.invoke_model(model, []))):
        model = Model(*errors)
        with pytest.raises(type(errors[-1])):
            make(model)
        assert model.calls == calls


def test_a_stall_then_an_answer_succeeds():
    assert run(Model(STALL, AIMessageChunk(content="ok")))[0] == "ok"


def test_the_chat_model_may_be_silent_as_long_as_the_setting_says():
    assert get_llm(Settings(_env_file=None)).stream_chunk_timeout == 300
    settings = Settings(free_claude_code_stream_chunk_timeout_seconds=45)
    assert get_llm(settings).stream_chunk_timeout == 45
