"""The tool registry and the loop that runs what the model asks for, with a fake model."""

import asyncio

import pytest
from langchain_anthropic import StreamChunkTimeoutError
from langchain_core.messages import AIMessageChunk, HumanMessage
from langchain_core.tools import BaseTool, tool

from src.agents.common.tool_loop import run_tool_loop
from src.core.exceptions import ToolNotFoundError
from src.tools.registry import get_tools, register


@register
@tool
def add_numbers(a: int, b: int) -> int:
    """Add two numbers."""
    return a + b


class Model:
    def __init__(self, *replies):
        self.replies, self.seen = list(replies), []

    def bind_tools(self, tools):
        return self

    async def astream(self, messages):
        self.seen = list(messages)
        yield self.replies.pop(0)


def call(name, **args):
    return AIMessageChunk(
        content="",
        tool_calls=[
            {
                "name": name,
                "args": args,
                "id": "1",
            }
        ],
    )


def run(model):
    events = []
    config = {"configurable": {"emit": lambda type_, **fields: events.append((str(type_), fields))}}
    answer = asyncio.run(
        run_tool_loop(
            model,
            [HumanMessage("2 + 3?")],
            get_tools(["add_numbers"]),
            config=config,
            step_id="s",
        )
    )
    return answer, events


def test_the_tool_the_model_asks_for_is_run():
    model = Model(call("add_numbers", a=2, b=3), AIMessageChunk(content="It is 5."))
    answer, events = run(model)
    assert answer == "It is 5."
    assert model.seen[-1].content == "5"
    assert [name for name, _ in events] == ["tool_call", "tool_result", "token"]


def test_an_unknown_tool_is_reported_to_the_model():
    model = Model(call("delete_everything"), AIMessageChunk(content="I cannot."))
    answer, events = run(model)
    assert answer == "I cannot." and events[1][1]["ok"] is False


def test_asking_for_an_unregistered_tool_fails():
    with pytest.raises(ToolNotFoundError):
        get_tools(["nothing"])


def test_a_slow_tool_may_set_its_own_timeout():
    class Slow(BaseTool):
        name: str = "slow"
        description: str = "Takes a while."
        metadata: dict = {"timeout_seconds": 5}

        async def _arun(self) -> str:
            await asyncio.sleep(0.05)
            return "done"

        def _run(self) -> str:
            raise NotImplementedError

    model = Model(call("slow"), AIMessageChunk(content="ok"))
    config = {"configurable": {"tool_timeout": 0.01}}
    asyncio.run(
        run_tool_loop(
            model,
            [HumanMessage("go")],
            [Slow()],
            config=config,
            step_id="s",
        )
    )
    assert model.seen[-1].content == "done"


def test_ask_user_shows_the_question_and_ends_the_reply_without_another_model_call():
    from src.tools.user.chat_ask_user import ChatAskUserTool

    asked = []
    model = Model(call("ask_user", question="Which tone?", options=["Formal", "Casual", "Formal"]))
    answer = asyncio.run(
        run_tool_loop(
            model,
            [HumanMessage("write an email")],
            [ChatAskUserTool(on_question=lambda question, options: asked.append((question, options)))],
            config={"configurable": {"emit": lambda type_, **fields: None}},
            step_id="s",
        )
    )

    assert answer == ""
    assert asked == [("Which tone?", ["Formal", "Casual"])]  # the same option twice is shown once
    assert model.replies == []  # no second call: the Model would have raised on an empty list


def test_ask_user_with_one_real_option_fails_and_the_reply_goes_on():
    from src.tools.user.chat_ask_user import ChatAskUserTool

    asked = []
    model = Model(
        call("ask_user", question="Which?", options=["Same", "Same"]),
        AIMessageChunk(content="I will decide."),
    )
    answer = asyncio.run(
        run_tool_loop(
            model,
            [HumanMessage("hi")],
            [ChatAskUserTool(on_question=lambda question, options: asked.append(question))],
            config={"configurable": {"emit": lambda type_, **fields: None}},
            step_id="s",
        )
    )

    assert asked == []
    assert answer == "I will decide."


def test_the_models_reasoning_is_sent_as_thinking_events_and_not_as_the_answer():
    model = Model(
        AIMessageChunk(
            content=[
                {"type": "thinking", "thinking": "Add them: 2 + 3."},
                {"type": "text", "text": "5"},
            ],
        )
    )

    answer, events = run(model)

    assert answer == "5"
    assert ("thinking", {"step_id": "s", "text": "Add them: 2 + 3."}) in events
    assert all(fields.get("text") != "Add them: 2 + 3." for kind, fields in events if kind == "token")


def test_an_empty_answer_is_asked_again_once_and_then_given_as_it_is():
    asked_twice = Model(AIMessageChunk(content=""), AIMessageChunk(content="Now an answer."))
    answer, _ = run(asked_twice)
    assert answer == "Now an answer."

    empty_twice = Model(AIMessageChunk(content=""), AIMessageChunk(content=""))
    answer, _ = run(empty_twice)
    assert answer == ""


def test_text_that_comes_with_a_thinking_block_is_the_answer_and_is_not_asked_again():
    # the shape a reply has when the proxy sends a thinking block: plain strings between the blocks
    model = Model(
        AIMessageChunk(
            content=[
                "The ball ",
                {"type": "thinking", "thinking": "Solve 2x + 1 = 1.10."},
                "costs 5 cents.",
            ],
        )
    )

    answer, events = run(model)

    assert answer == "The ball costs 5 cents."
    assert [fields["text"] for kind, fields in events if kind == "token"] == ["The ball costs 5 cents."]
    assert model.replies == []


@register
@tool
def look_at_page(topic: str) -> dict:
    """Show the model a picture."""
    return {"status": "completed", "model_images": [{"media_type": "image/png", "data": "QUJD"}]}


def test_a_picture_from_a_tool_is_shown_to_the_model_after_the_tool_results_and_not_in_them():
    model = Model(call("look_at_page", topic="x"), AIMessageChunk(content="I read it."))
    events = []
    config = {"configurable": {"emit": lambda type_, **fields: events.append((str(type_), fields))}}

    answer = asyncio.run(
        run_tool_loop(
            model,
            [HumanMessage("look")],
            get_tools(["look_at_page"]),
            config=config,
            step_id="s",
        )
    )

    assert answer == "I read it."
    *_, tool_message, picture_message = model.seen
    # the tool result is text without the picture
    assert tool_message.type == "tool"
    assert "QUJD" not in tool_message.content
    # the picture follows the tool result, as an image the model can see
    image = picture_message.content[1]
    assert picture_message.type == "human"
    assert image == {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "QUJD"}}
    # and it does not go to the client as part of the result
    assert all("QUJD" not in str(fields) for _, fields in events)


class StallingModel(Model):
    """A reply that is an exception is raised in place of a chunk; a list is streamed item by item."""

    calls = 0

    async def astream(self, messages):
        self.calls += 1
        self.seen = list(messages)
        reply = self.replies.pop(0)
        for item in reply if isinstance(reply, list) else [reply]:
            if isinstance(item, Exception):
                raise item
            yield item


def test_a_call_that_times_out_before_its_first_chunk_is_made_again_without_running_tools_again():
    model = StallingModel(
        call("add_numbers", a=2, b=3),
        StreamChunkTimeoutError(120.0),
        AIMessageChunk(content="It is 5."),
    )
    answer, events = run(model)
    assert answer == "It is 5."
    assert model.calls == 3
    assert [name for name, _ in events] == ["tool_call", "tool_result", "token"]


def test_a_second_timeout_of_the_same_call_is_raised():
    model = StallingModel(StreamChunkTimeoutError(120.0), StreamChunkTimeoutError(120.0))
    with pytest.raises(StreamChunkTimeoutError):
        run(model)
    assert model.calls == 2


def test_a_timeout_after_part_of_the_answer_is_not_retried():
    model = StallingModel([AIMessageChunk(content="It is "), StreamChunkTimeoutError(120.0)])
    with pytest.raises(StreamChunkTimeoutError):
        run(model)
    assert model.calls == 1
