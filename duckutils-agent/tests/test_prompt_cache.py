"""Anthropic prompt caching of the chat tool loop: the breakpoints, and the flag that switches them."""

import asyncio

from langchain_anthropic import ChatAnthropic
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import tool

from src.agents.common.llm import CachedChatAnthropic, add_cache_breakpoints, get_llm
from src.core.config import Settings
from src.core.feature_flags import FeatureFlag
from tests.test_browser import drive, make_service, payload
from tests.test_chat_tools import FakeModel
from tests.test_feature_flags import FakeBackend, is_enabled, make_service as flag_service, set_flags

MAX_BREAKPOINTS = 4


@tool
def first_tool(text: str) -> str:
    """The first tool."""
    return text


@tool
def last_tool(text: str) -> str:
    """The last tool."""
    return text


def history(rounds: int) -> list:
    """The messages of a tool loop after `rounds` rounds of one tool call."""
    messages: list = [
        SystemMessage(content="You are Duck."),
        HumanMessage(content="Use the tool."),
    ]
    for number in range(rounds):
        call_id = f"call-{number}"
        messages.append(
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "name": "first_tool",
                        "args": {"text": "x"},
                        "id": call_id,
                    }
                ],
            )
        )
        messages.append(ToolMessage(content=f"result {number}", tool_call_id=call_id))

    return messages


def request_of(llm, messages) -> dict:
    """The request the model would send, with the tools bound as the tool loop binds them."""
    bound = llm.bind_tools([first_tool, last_tool])

    return llm._get_request_payload(messages, **bound.kwargs)


def breakpoints(payload: dict) -> list[str]:
    """Where the request has a cache_control, in the order the API reads it."""
    found = [f"tool:{tool['name']}" for tool in payload.get("tools", []) if "cache_control" in tool]
    system = payload.get("system")
    if isinstance(system, list):
        found += ["system" for block in system if "cache_control" in block]
    for number, message in enumerate(payload["messages"]):
        content = message["content"]
        if isinstance(content, list):
            found += [f"message:{number}" for block in content if "cache_control" in block]

    return found


def test_the_request_has_a_breakpoint_on_the_last_tool_the_system_prompt_and_the_last_message():
    llm = get_llm(Settings(), prompt_cache=True)

    request = request_of(llm, history(rounds=1))

    assert isinstance(llm, CachedChatAnthropic)
    assert breakpoints(request) == ["tool:last_tool", "system", "message:2"]
    assert request["system"][-1]["cache_control"] == {"type": "ephemeral"}
    assert request["tools"][-1]["cache_control"] == {"type": "ephemeral"}
    last_block = request["messages"][-1]["content"][-1]
    assert last_block["type"] == "tool_result"
    assert last_block["cache_control"] == {"type": "ephemeral"}


def test_the_breakpoint_of_the_history_moves_with_each_round_and_there_are_never_more_than_four():
    llm = get_llm(Settings(), prompt_cache=True)

    for rounds in range(0, 6):
        request = request_of(llm, history(rounds))
        found = breakpoints(request)

        assert len(found) <= MAX_BREAKPOINTS
        # one on the last message of this round only: the one of the round before is gone
        assert len([name for name in found if name.startswith("message:")]) == 1
        assert found[-1] == f"message:{len(request['messages']) - 1}"


def test_without_the_flag_the_request_has_no_cache_control_at_all():
    llm = get_llm(Settings(), prompt_cache=False)

    request = request_of(llm, history(rounds=2))

    assert type(llm) is ChatAnthropic
    assert breakpoints(request) == []
    assert "cache_control" not in str(request)


def test_the_breakpoints_are_put_on_the_request_of_any_anthropic_style_payload_and_only_there():
    plain = {
        "system": "rules",
        "tools": [{"name": "a"}, {"name": "b"}],
        "messages": [{"role": "user", "content": "hi"}],
    }

    marked = add_cache_breakpoints(plain)

    assert breakpoints(marked) == ["tool:b", "system", "message:0"]
    # a message that has no text is not marked: the API refuses cache_control on an empty block
    empty = add_cache_breakpoints({"messages": [{"role": "user", "content": [{"type": "text", "text": ""}]}]})
    assert breakpoints(empty) == []
    # a request with no tools and no system is only marked on its message
    only_message = add_cache_breakpoints({"messages": [{"role": "user", "content": "hi"}]})
    assert breakpoints(only_message) == ["message:0"]


def test_the_cache_numbers_of_a_call_are_logged_next_to_the_model_call(monkeypatch):
    from src.agents.common import tool_loop

    logged = []
    monkeypatch.setattr(
        tool_loop.logger, "debug", lambda event, **fields: logged.append((event, fields))
    )

    class Model:
        def bind_tools(self, tools):
            return self

        async def astream(self, messages):
            yield AIMessageChunk(
                content="done",
                usage_metadata={
                    "input_tokens": 7000,
                    "output_tokens": 30,
                    "total_tokens": 7030,
                    "input_token_details": {
                        "cache_creation": 6500,
                        "cache_read": 0,
                    },
                },
            )

    asyncio.run(
        tool_loop.run_tool_loop(
            Model(),
            [HumanMessage(content="hi")],
            [],
            config={},
            step_id="s",
        )
    )

    call = next(fields for event, fields in logged if event == "model_call")
    assert call["cache_creation_input_tokens"] == 6500  # noqa: PLR2004
    assert call["cache_read_input_tokens"] == 0


def test_the_flag_is_on_by_default_and_the_admin_can_switch_it_off():
    assert FeatureFlag.PROMPT_CACHE.value == "prompt_cache"

    # the backend does not list it, or cannot be reached: on
    assert is_enabled(flag_service(FakeBackend({})), FeatureFlag.PROMPT_CACHE) is True
    assert is_enabled(flag_service(FakeBackend(None)), FeatureFlag.PROMPT_CACHE) is True
    # switched off on the admin page
    off = flag_service(FakeBackend({"prompt_cache": False}))
    assert is_enabled(off, FeatureFlag.PROMPT_CACHE) is False
    # the other flags stay off by default
    assert is_enabled(flag_service(FakeBackend({})), FeatureFlag.BROWSER_TOOLS) is False


def run_with_flag(monkeypatch, *flags_on: FeatureFlag) -> list[bool]:
    """Runs one reply and returns the `prompt_cache` each get_llm of the run was asked for."""
    from src.services.chat import reply_service as reply_module

    set_flags(monkeypatch, *flags_on)
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools="calculator"))
    asked = []

    def get_llm_of_run(settings, model_name=None, thinking=False, prompt_cache=False, **kwargs):
        asked.append(prompt_cache)

        return model

    monkeypatch.setattr(reply_module, "get_llm", get_llm_of_run)
    asyncio.run(drive(service, payload(False), lambda data: {"ok": True}))

    return asked


def test_a_run_reads_the_flag_when_it_starts_and_asks_the_model_for_the_cache_only_when_on(
    monkeypatch,
):
    assert run_with_flag(monkeypatch, FeatureFlag.PROMPT_CACHE) == [True]
    assert run_with_flag(monkeypatch) == [False]
