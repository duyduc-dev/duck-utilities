"""The leader and its subagents: which are offered, that they run at once, apart, and within limits."""

import asyncio

from langchain_core.messages import AIMessageChunk, HumanMessage, ToolMessage
from langchain_core.tools import BaseTool

from src.agents.chat.prompts.code import CODE_PROMPT
from src.agents.chat.prompts.system import SYSTEM_PROMPT
from src.agents.common.tool_loop import run_tool_loop
from src.core.config import Settings
from src.tools.image.chat_generate_image import ChatGenerateImageTool
from src.tools.subagent.chat_ask_expert import ChatAskExpertTool
from src.tools.subagent.chat_ask_illustrator import ChatAskIllustratorTool
from tests.test_chat_tools import FakeModel, make_service, names, read

MESSAGE = {"messages": [{"role": "user", "content": "Read my cards"}], "model_id": "m1"}


def calls(*items):
    return AIMessageChunk(
        content="",
        tool_calls=[{"name": name, "args": args, "id": str(i)} for i, (name, args) in enumerate(items)],
    )


def expert(role, question="What does it mean?"):
    return "ask_expert", {"role": role, "question": question}


class Team:
    """One fake model for everybody: the system prompt says who is asking.

    The specialists wait until `together` of them are working, so they only finish when run at once.
    """

    def __init__(self, *leader, together=1):
        self.leader = FakeModel(*leader)
        self.together = together
        self.asked = []  # (tools offered, messages) of each specialist
        self.offered = []  # the leader's tools

    def bind_tools(self, tools):
        return Bound(self, [tool.name for tool in tools])

    def astream(self, messages):  # a model with no tools is used as it is
        return Bound(self, []).astream(messages)


class Bound:
    def __init__(self, team, tools):
        self.team, self.tools = team, tools

    async def astream(self, messages):
        if messages[0].content.startswith("<identity>\nYou are DuckUtils Assistant"):  # the leader; the specialists have their own prompt
            self.team.offered = self.tools
            async for chunk in self.team.leader.astream(messages):
                yield chunk
            return
        self.team.asked.append((self.tools, messages))
        async with asyncio.timeout(2):
            while len(self.team.asked) < self.team.together:
                await asyncio.sleep(0.001)
        role = messages[0].content.split("in this role: ")[1].split(".")[0]
        yield AIMessageChunk(content=f"notes of the {role}")


def answer(monkeypatch, team, **settings):
    settings = Settings(**{"chat_tools": "calculator,ask_expert", **settings})
    service = make_service(monkeypatch, team, settings=settings)
    return asyncio.run(read(service, MESSAGE))


def results(team):
    return [m.content for m in team.leader.seen if isinstance(m, ToolMessage)]


def test_the_leader_asks_as_many_specialists_as_it_likes_and_they_work_at_once_and_apart(monkeypatch):
    roles = ["tarot reader", "historian", "psychologist"]
    team = Team(
        calls(*(expert(role, f"For the {role}?") for role in roles)),
        AIMessageChunk(content="Your reading."),
        together=3,
    )

    chunks = answer(monkeypatch, team, chat_tools="calculator,ask_expert,web_search,fetch_url")

    assert results(team) == [f"notes of the {role}" for role in roles]
    for (tools, messages), role in zip(team.asked, roles):
        assert tools == ["web_search", "fetch_url"]  # no other tool, and no subagent
        # only its own question: not the conversation, not the others
        assert [type(m).__name__ for m in messages] == ["SystemMessage", "HumanMessage"]
        assert messages[1].content == f"For the {role}?"
    events = names(chunks)
    assert events[1:7] == ["tool_call"] * 3 + ["tool_result"] * 3
    # nothing the specialists wrote is sent as the reply
    assert events.count("delta") == 1


def test_a_specialist_has_no_web_tool_that_the_chat_does_not_have(monkeypatch):
    team = Team(calls(expert("historian")), AIMessageChunk(content="ok"))
    answer(monkeypatch, team)
    assert team.asked[0][0] == []


def test_specialists_over_the_cap_are_told_to_the_leader_and_the_reply_goes_on(monkeypatch):
    team = Team(
        calls(expert("one"), expert("two"), expert("three")),
        calls(expert("four")),
        AIMessageChunk(content="Done."),
        together=2,
    )

    chunks = answer(monkeypatch, team, chat_max_specialists=2)

    assert len(team.asked) == 2  # the others were never run
    refused = results(team)[2:]
    assert len(refused) == 2 and all("Do the rest yourself" in text for text in refused)
    assert "error" not in names(chunks) and names(chunks)[-1] == "completed"


def test_subagents_are_offered_only_when_the_settings_allow_them(monkeypatch):
    def offered(**settings):
        team = Team(AIMessageChunk(content="ok"))
        answer(monkeypatch, team, **settings)
        return team.offered

    everything = "calculator,generate_image,ask_expert,ask_illustrator"
    assert offered(chat_tools=everything) == ["calculator", "generate_image", "ask_illustrator", "ask_expert"]
    assert offered(chat_tools="calculator") == ["calculator"]
    # the illustrator draws with generate_image
    assert offered(chat_tools="calculator,ask_illustrator") == ["calculator"]
    assert offered(chat_tools="calculator,ask_expert", chat_max_specialists=0) == ["calculator"]
    assert {"ask_expert", "ask_illustrator"} <= set(Settings(_env_file=None).chat_tool_names)


class Painter:
    def __init__(self, prompt="a calm lake"):
        self.prompt = prompt

    def bind_tools(self, tools):
        return self

    async def ainvoke(self, messages):
        await asyncio.sleep(0)
        return calls(("generate_image", {"prompt": self.prompt}))


class Canvas(ChatGenerateImageTool):
    drawn: list = []
    fail: bool = False

    async def _arun(self, prompt: str, shape: str = "square"):
        if self.fail:
            return "The image service is not reachable."
        self.drawn.append(prompt)
        return {"status": "completed"}


def illustrator(fail=False, prompt="a calm lake"):
    canvas = Canvas.model_construct(name="generate_image", drawn=[], fail=fail)
    return ChatAskIllustratorTool(llm=Painter(prompt), image_tool=canvas), canvas


def test_the_illustrator_draws_once_even_when_asked_twice_at_once():
    tool, canvas = illustrator()

    async def run():
        return await asyncio.gather(*(tool.ainvoke({"subject": "a lake"}) for _ in range(2)))

    first, second = asyncio.run(run())

    assert canvas.drawn == ["a calm lake"]
    assert "attached" in first and "already has its illustration" in second


def test_a_picture_that_failed_does_not_use_up_the_one_of_the_reply():
    tool, canvas = illustrator(fail=True)
    assert "not reachable" in asyncio.run(tool.ainvoke({"subject": "a lake"}))
    canvas.fail = False
    assert "attached" in asyncio.run(tool.ainvoke({"subject": "a lake"}))


def test_an_image_prompt_that_is_too_long_is_cut_and_still_drawn():
    tool, canvas = illustrator(prompt="x" * 1500)
    assert "attached" in asyncio.run(tool.ainvoke({"subject": "a lake"}))
    assert canvas.drawn == ["x" * 1000]


def test_only_parallel_tools_run_at_once_and_results_keep_the_order_of_the_calls():
    log = []

    class Slow(BaseTool):
        name: str
        description: str = "test"
        metadata: dict = {}
        delay: float

        async def _arun(self) -> str:
            log.append(f"start {self.name}")
            await asyncio.sleep(self.delay)
            log.append(f"end {self.name}")
            return self.name

        def _run(self) -> str:
            raise NotImplementedError

    tools = [
        Slow(name="slow", delay=0.02, metadata={"parallel": True}),
        Slow(name="plain", delay=0),
        Slow(name="fast", delay=0, metadata={"parallel": True}),
    ]
    model = FakeModel(calls(("slow", {}), ("plain", {}), ("fast", {})), AIMessageChunk(content="ok"))
    events = []
    config = {"configurable": {"emit": lambda type_, **fields: events.append((str(type_), fields.get("tool")))}}

    asyncio.run(run_tool_loop(model, [HumanMessage("go")], tools, config=config, step_id="s"))

    assert log == ["start slow", "start fast", "end fast", "end slow", "start plain", "end plain"]
    assert [tool for kind, tool in events if kind == "tool_result"] == ["slow", "fast", "plain"]


def test_the_leader_is_taught_to_delegate_and_widgets_to_send_back_the_choice():
    for text in ("<leading>", "ask_expert", "ask_illustrator", "window.duck.send", "be proactive with it", "text-only answer"):
        assert text in SYSTEM_PROMPT
    assert "things you know well. Subagents" in SYSTEM_PROMPT.replace("\n", " ")
    assert "duck.send" not in CODE_PROMPT and "ask_expert" not in CODE_PROMPT


def test_the_forced_answer_after_the_round_limit_reaches_the_chat(monkeypatch):
    team = Team(calls(("calculator", {"expression": "1"})), AIMessageChunk(content="Forced."))

    async def ainvoke(self, messages):
        return AIMessageChunk(content="Forced.")

    monkeypatch.setattr(Bound, "ainvoke", ainvoke, raising=False)
    chunks = answer(monkeypatch, team, chat_tools="calculator", chat_max_tool_rounds=1)

    assert [c for c in chunks if c.startswith("event: delta")] == ['event: delta\ndata: {"text": "Forced."}\n\n']
