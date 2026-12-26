"""Fewer model rounds for a browser task: the tab list in the prompt, the page in the result of a
tool, and the summary line of a browser run."""

import asyncio

import pytest

from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, ToolMessage
from langchain_core.tools import BaseTool

from src.agents.common import tool_loop
from src.agents.common.page_snapshots import PRUNED_MARKER, prune_page_snapshots
from src.core.config import Settings
from src.core.events import EventType
from src.core.feature_flags import FeatureFlag
from src.services.chat.browser_requests import BrowserRequests
from src.services.chat.chat_tools import ActiveRun, ChatRunContext, ChatToolBuilder
from src.tools.browser.chat_browser import (
    FAST_ELEMENTS,
    FAST_TEXT_CHARACTERS,
    PROMPT_TABS,
    PROMPT_TITLE_CHARACTERS,
    PROMPT_URL_CHARACTERS,
    BrowserAttachTool,
    BrowserBackTool,
    BrowserClickTool,
    BrowserDetachTool,
    BrowserFindTool,
    BrowserNavigateTool,
    BrowserOpenTool,
    BrowserPressTool,
    BrowserReadTool,
    BrowserScrollTool,
    BrowserTypeTool,
    BrowserWaitTool,
    compact_tabs,
)
from tests.test_browser import (
    ALL,
    FakeBrowser,
    call,
    drive,
    make_service,
    payload,
    run_tool,
)
from tests.test_chat_tools import FakeModel
from tests.test_feature_flags import set_flags
from tests.test_claude_mcp import STEP, call_tool, make_server

TAB = {"id": 12, "title": "Docs", "url": "https://docs.test/"}


def page(count=3, text="hello"):
    """What the extension answers to `list` (with the tab) and to `read`."""
    return {
        "ok": True,
        "tab": TAB,
        "text": text,
        "elements": [{"tag": "a", "label": f"link {number}"} for number in range(1, count + 1)],
    }


# --- the page comes with the result ---


def test_the_read_tool_returns_the_text_and_the_elements_in_one_result():
    browser = FakeBrowser(lambda fields: page())

    result = run_tool(BrowserReadTool(session=browser.session()), tab_id=12)

    assert result.startswith("Read the page.\nhello\n\n")
    assert "Page: Docs — https://docs.test/" in result
    assert "1. a: link 1\n2. a: link 2\n3. a: link 3" in result
    assert [event["action"] for event in browser.events] == ["read", "list"]


def test_the_open_tool_returns_title_text_and_elements_in_one_result():
    browser = FakeBrowser(lambda fields: page())

    result = run_tool(BrowserOpenTool(session=browser.session()), url="https://docs.test/")

    assert result.startswith("Opened Docs (https://docs.test/) as tab 12.")
    assert "Text:\nhello" in result and "1. a: link 1" in result
    assert [event["action"] for event in browser.events] == ["open", "list", "read"]
    assert browser.events[1]["tab_id"] == 12 and browser.events[2]["tab_id"] == 12


def test_click_and_type_return_the_new_page_with_the_numbers_the_next_action_expects():
    browser = FakeBrowser(lambda fields: page())
    session = browser.session()

    clicked = run_tool(BrowserClickTool(session=session), index=2, tab_id=12)
    typed = run_tool(BrowserTypeTool(session=session), index=1, text="x", tab_id=12)

    for result in (clicked, typed):
        assert "Page: Docs — https://docs.test/" in result
        assert "1. a: link 1" in result  # counted from 1, as the click tool takes it
    assert [event["action"] for event in browser.events] == ["click", "list", "type", "list"]
    assert browser.events[0]["index"] == 1  # 0-based on the wire: element 2 of the list


def test_the_page_text_is_cut_at_the_cap_with_a_marker():
    browser = FakeBrowser(lambda fields: page(text="x" * (FAST_TEXT_CHARACTERS + 500)))

    result = run_tool(BrowserReadTool(session=browser.session()))

    shown = result.split("\n[truncated]")[0].removeprefix("Read the page.\n")
    assert len(shown) == FAST_TEXT_CHARACTERS
    assert f"[truncated] the page text is longer than {FAST_TEXT_CHARACTERS} characters." in result


def test_the_elements_are_cut_at_the_cap_with_a_marker():
    browser = FakeBrowser(lambda fields: page(count=FAST_ELEMENTS + 15))

    result = run_tool(BrowserClickTool(session=browser.session()), index=1)

    assert f"{FAST_ELEMENTS}. a: link {FAST_ELEMENTS}" in result
    assert f"{FAST_ELEMENTS + 1}. a:" not in result
    assert "[truncated] 15 more elements are not shown." in result


def test_a_page_that_cannot_be_listed_still_gives_the_result_of_the_action():
    def respond(fields):
        return {"ok": False, "error": "no page"} if fields["action"] == "list" else {"ok": True}

    browser = FakeBrowser(respond)

    result = run_tool(BrowserClickTool(session=browser.session()), index=1)

    assert result.startswith("Clicked element 1.")
    assert "[The page could not be listed: call browser_list.]" in result


def test_the_tools_that_return_the_page_say_so():
    session = FakeBrowser().session()

    for tool in (BrowserOpenTool, BrowserClickTool, BrowserTypeTool):
        assert "do not call browser_list or browser_read again" in tool(session=session).description
    assert "numbered elements" in BrowserReadTool(session=session).description


# --- the tab list in the prompt ---


def test_the_tab_list_is_compact_and_capped():
    tabs = [
        {
            "id": number,
            "title": "T" * 200,
            "url": "https://x.test/" + "u" * 300,
            "active": number == 1,
            "groupTitle": "DuckAI" if number == 2 else None,
        }
        for number in range(1, PROMPT_TABS + 6)
    ]

    lines = compact_tabs(tabs).split("\n")

    assert len(lines) == PROMPT_TABS + 1
    assert lines[0] == f"- id 1 (active): {'T' * PROMPT_TITLE_CHARACTERS} — {('https://x.test/' + 'u' * 300)[:PROMPT_URL_CHARACTERS]}"
    assert "[DuckAI]" in lines[1]
    assert lines[-1] == "[truncated] 5 more tabs are not shown."
    assert compact_tabs([]) == ""


def run_with_tabs(monkeypatch, answer, connected=True, chat_tools=ALL, memory=None):
    """One reply: the system prompt the model got, and the requests the frontend received."""
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=chat_tools))
    body = payload(connected)
    if memory:
        body["memory"] = memory

    events = asyncio.run(drive(service, body, answer))
    requests = [data for name, data in events if name == "browser_request"]

    prompt = str(model.seen[0].content) if model.seen else ""

    return prompt, requests


def test_the_tab_list_comes_after_the_stable_prompt_and_is_asked_before_the_first_model_call(
    monkeypatch,
):
    prompt, requests = run_with_tabs(
        monkeypatch,
        lambda data: {
            "ok": True,
            "tabs": [
                {
                    "id": 7,
                    "title": "Mail",
                    "url": "https://mail.test",
                    "active": True,
                }
            ],
        },
    )

    assert [request["action"] for request in requests] == ["tabs"]
    assert "<open_tabs>" in prompt and "- id 7 (active): Mail — https://mail.test" in prompt
    # after the rules and every other part of the prompt: the end, so the cached prefix is intact
    assert prompt.index("<open_tabs>") > prompt.index("</browser_tools>")
    assert prompt.rstrip().endswith("</open_tabs>")


def test_the_tab_list_stays_after_the_memory_too(monkeypatch):
    prompt, _ = run_with_tabs(
        monkeypatch,
        lambda data: {"ok": True, "tabs": [{"id": 1, "title": "A", "url": "https://a.test"}]},
        memory={
            "custom_instructions": "Call me Captain.",
            "documents": [],
        },
    )

    assert "Call me Captain." in prompt
    assert prompt.index("<open_tabs>") > prompt.index("Call me Captain.")


def test_a_browser_that_does_not_answer_the_tab_list_does_not_stop_the_run(monkeypatch):
    prompt, requests = run_with_tabs(
        monkeypatch, lambda data: {"ok": False, "error": "no extension"}
    )

    assert [request["action"] for request in requests] == ["tabs"]
    assert "<open_tabs>" not in prompt


def test_no_tab_list_is_asked_without_the_extension_or_without_the_tabs_tool(monkeypatch):
    _, requests = run_with_tabs(monkeypatch, lambda data: {"ok": True}, connected=False)
    assert requests == []

    _, requests = run_with_tabs(
        monkeypatch,
        lambda data: {"ok": True},
        chat_tools="browser_read,browser_list",
    )
    assert requests == []


def test_the_model_reads_a_page_in_one_round_after_the_tab_list(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(call("browser_read", "1", tab_id=12), AIMessageChunk(content="Done."))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    asyncio.run(drive(service, payload(True), lambda data: page()))

    results = [m.content for m in model.seen if isinstance(m, ToolMessage)]
    assert len(results) == 1 and "1. a: link 1" in results[0]


# --- the summary of a browser run ---


class SummedModel:
    """A model that calls a tool once, then answers; each call reports its tokens."""

    def __init__(self, tool_name):
        self.tool_name = tool_name
        self.calls = 0

    def bind_tools(self, tools):
        return self

    async def astream(self, messages):
        self.calls += 1
        usage = {"input_tokens": 1000, "output_tokens": 20, "total_tokens": 1020}
        if self.calls == 1:
            yield AIMessageChunk(
                content="",
                tool_calls=[{"name": self.tool_name, "args": {}, "id": "1"}],
                usage_metadata=usage,
            )
        else:
            yield AIMessageChunk(content="done", usage_metadata=usage)


def summary_lines(monkeypatch, tool_name):
    from langchain_core.tools import tool

    logged = []
    monkeypatch.setattr(
        tool_loop.logger, "info", lambda event, **fields: logged.append((event, fields))
    )

    @tool
    def browser_tabs() -> str:
        """Tabs."""
        return "none"

    @tool
    def calculator() -> str:
        """Maths."""
        return "1"

    asyncio.run(
        tool_loop.run_tool_loop(
            SummedModel(tool_name),
            [HumanMessage(content="hi")],
            [browser_tabs, calculator],
            config={},
            step_id="s",
        )
    )

    return [fields for event, fields in logged if event == "browser_run_summary"]


def test_a_browser_run_logs_one_summary_with_rounds_tokens_and_time(monkeypatch):
    lines = summary_lines(monkeypatch, "browser_tabs")

    assert len(lines) == 1
    assert lines[0]["rounds"] == 2  # noqa: PLR2004
    assert lines[0]["input_tokens"] == 2000  # noqa: PLR2004
    assert lines[0]["output_tokens"] == 40  # noqa: PLR2004
    assert lines[0]["elapsed_seconds"] >= 0


def test_a_run_without_a_browser_tool_logs_no_summary(monkeypatch):
    assert summary_lines(monkeypatch, "calculator") == []


def run_of_the_claude_agent(chat_tools="calculator,browser_tabs"):
    """A server, and the run its agent is answering, with a browser that answers every request."""
    server, claude, builder = make_server(chat_tools=chat_tools)
    registry = BrowserRequests()

    def emit(type_, **fields):
        if type_ == EventType.BROWSER_REQUEST:
            asyncio.get_running_loop().call_soon(
                registry.resolve, "run-1", "alice", fields["id"], {"ok": True, "tabs": []}
            )

    built = builder.build(
        ChatRunContext(
            config={"configurable": {"emit": emit}},
            step_id=STEP,
            turns=[{"role": "user", "content": "hi"}],
            run_id="run-1",
            user_id="alice",
            browser=registry,
            browser_on=True,
        )
    )
    run = ActiveRun(built=built, step_id=STEP, system_prompt="")
    claude.runs["11111111-2222-3333-4444-555555555555"] = run

    return server, run


def test_the_claude_agent_counts_its_browser_calls_for_its_summary():
    server, run = run_of_the_claude_agent()
    call_tool(server, "calculator", {"expression": "1 + 1"})
    assert run.browser_calls == 0

    server, run = run_of_the_claude_agent()
    call_tool(server, "browser_tabs", {})
    assert run.browser_calls == 1


# --- scroll, press, navigate, back, wait, find, attach, detach ---


def answer_by_action(**answers):
    """The extension: the answer for each action, and the page for `list` and `read`."""

    def respond(fields):
        return answers.get(fields["action"]) or page()

    return respond


def test_scroll_sends_the_direction_and_returns_the_new_part_of_the_page():
    browser = FakeBrowser(
        answer_by_action(scroll={"ok": True, "text": "Scrolled to the bottom", "tab": TAB})
    )

    result = run_tool(BrowserScrollTool(session=browser.session()), direction="bottom", tab_id=12)

    assert browser.events[0]["action"] == "scroll"
    assert browser.events[0]["text"] == "bottom" and browser.events[0]["tab_id"] == 12
    assert browser.events[0]["front"] is True  # the first act of the run
    assert result.startswith("Scrolled to the bottom\n")
    # the user wants to see the bottom: the visible text comes with the result, then the elements
    assert "Text:\nhello" in result and "1. a: link 1" in result
    assert [event["action"] for event in browser.events] == ["scroll", "list", "read"]


def test_scroll_takes_only_the_four_directions():
    tool = BrowserScrollTool(session=FakeBrowser().session())

    with pytest.raises(Exception, match="direction"):
        asyncio.run(tool.ainvoke({"direction": "sideways"}))


def test_press_sends_the_key_and_returns_the_page_and_takes_only_known_keys():
    browser = FakeBrowser(answer_by_action(press={"ok": True, "text": "Pressed End", "tab": TAB}))
    tool = BrowserPressTool(session=browser.session())

    result = run_tool(tool, key="End")

    assert browser.events[0]["action"] == "press" and browser.events[0]["text"] == "End"
    assert result.startswith("Pressed End\n") and "Text:\nhello" in result
    with pytest.raises(Exception, match="key"):
        asyncio.run(tool.ainvoke({"key": "F13"}))


def test_navigate_and_back_move_the_tab_and_return_its_new_page():
    moved = {"ok": True, "tab": {"id": 12, "title": "Next", "url": "https://next.test/"}}
    browser = FakeBrowser(answer_by_action(navigate=moved, back=moved))
    session = browser.session()

    navigated = run_tool(
        BrowserNavigateTool(session=session), url="https://next.test/", tab_id=12
    )
    went_back = run_tool(BrowserBackTool(session=session), tab_id=12)

    assert browser.events[0]["action"] == "navigate"
    assert browser.events[0]["url"] == "https://next.test/" and browser.events[0]["front"] is True
    assert navigated.startswith("Loaded Next (https://next.test/).\n")
    assert went_back.startswith("Went back to Next (https://next.test/).\n")
    assert "1. a: link 1" in navigated and "1. a: link 1" in went_back
    assert "front" not in browser.events[2]  # the second act on the same tab
    # a move waits for the user's approval, like a click
    assert BrowserNavigateTool(session=session).metadata["timeout_seconds"] == 190  # noqa: PLR2004
    assert BrowserBackTool(session=session).metadata["timeout_seconds"] == 190  # noqa: PLR2004


def test_navigate_refuses_an_address_that_is_not_http_and_sends_nothing():
    browser = FakeBrowser(lambda fields: page())

    result = run_tool(BrowserNavigateTool(session=browser.session()), url="file:///etc/passwd")

    assert result == "Error: only http and https addresses can be loaded."
    assert browser.events == []


def test_wait_sends_the_seconds_or_none_and_returns_what_the_extension_says():
    browser = FakeBrowser(lambda fields: {"ok": True, "text": "Waited 3 s"})
    tool = BrowserWaitTool(session=browser.session())

    assert run_tool(tool, seconds=3) == "Waited 3 s"
    run_tool(tool)

    assert browser.events[0]["seconds"] == 3
    assert "seconds" not in browser.events[1]  # the extension waits for the page to load
    assert tool.metadata["timeout_seconds"] == 70  # noqa: PLR2004
    with pytest.raises(Exception, match="seconds"):
        asyncio.run(tool.ainvoke({"seconds": 26}))
    with pytest.raises(Exception, match="seconds"):
        asyncio.run(tool.ainvoke({"seconds": 0}))


def test_find_sends_the_label_and_numbers_the_matches_from_one():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "elements": [
                {"tag": "button", "label": "Buy now"},
                {"tag": "a", "label": "Buy later"},
            ],
        }
    )

    result = run_tool(BrowserFindTool(session=browser.session()), label="buy")

    assert browser.events[0]["action"] == "find" and browser.events[0]["text"] == "buy"
    assert "1. button: Buy now\n2. a: Buy later" in result
    assert len(browser.events) == 1  # nothing is chained: the matches are the answer


def test_find_with_no_match_and_with_too_many_matches():
    nothing = FakeBrowser(lambda fields: {"ok": True, "elements": []})
    many = FakeBrowser(
        lambda fields: {"ok": True, "elements": [{"tag": "a", "label": "x"}] * (FAST_ELEMENTS + 5)}
    )

    assert run_tool(BrowserFindTool(session=nothing.session()), label="zzz") == (
        "No element matches 'zzz'."
    )
    result = run_tool(BrowserFindTool(session=many.session()), label="x")
    assert result.endswith("[truncated] 5 more elements are not shown.")


def test_attach_and_detach_return_the_text_of_the_extension():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "text": "Debugger attached; it detaches by itself in 60 s"
            if fields["action"] == "attach"
            else "Debugger detached",
        }
    )
    session = browser.session()

    attached = run_tool(BrowserAttachTool(session=session), seconds=60, tab_id=12)
    detached = run_tool(BrowserDetachTool(session=session), tab_id=12)

    assert attached == "Debugger attached; it detaches by itself in 60 s"
    assert detached == "Debugger detached"
    assert browser.events[0]["action"] == "attach" and browser.events[0]["seconds"] == 60
    assert browser.events[1]["action"] == "detach"
    # they change nothing on the page: no front, no chained request
    assert all("front" not in event for event in browser.events) and len(browser.events) == 2  # noqa: PLR2004


def test_an_error_of_the_extension_comes_back_as_text_for_these_tools():
    browser = FakeBrowser(lambda fields: {"ok": False, "error": "text must be one of Enter"})

    result = run_tool(BrowserPressTool(session=browser.session()), key="End")

    assert result == "Error: text must be one of Enter."


def test_the_prompt_tells_the_model_it_can_scroll_and_press_keys():
    from src.agents.chat.prompts.system import BROWSER_RULES

    assert "You CAN scroll" in BROWSER_RULES
    assert "never tell the user to do any of these by hand" in BROWSER_RULES.replace("Never", "never")
    for name in ("browser_scroll", "browser_press", "browser_navigate", "browser_wait", "browser_find"):
        assert name in BROWSER_RULES


def test_the_frontend_gets_seconds_and_text_of_the_new_requests(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(
        call("browser_wait", "1", seconds=2),
        call("browser_scroll", "2", direction="bottom"),
        AIMessageChunk(content="Done."),
    )
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    events = asyncio.run(drive(service, payload(True), lambda data: page()))
    requests = {
        data["action"]: data
        for name, data in events
        if name == "browser_request" and data["action"] in ("wait", "scroll")
    }

    assert requests["wait"]["seconds"] == 2
    assert requests["scroll"]["text"] == "bottom" and requests["scroll"]["front"] is True


# --- old page snapshots are pruned from the history ---


def tool_round(call_id, name, args, content):
    """An assistant message that calls a tool, and the tool's result."""
    return [
        AIMessage(content="", tool_calls=[{"id": call_id, "name": name, "args": args}]),
        ToolMessage(content=content, tool_call_id=call_id, name=name),
    ]


def snapshot(action, count=20):
    elements = "\n".join(f"{number}. a: link {number}" for number in range(1, count + 1))
    return f"{action}\nPage: Docs — https://docs.test/\nElements:\n{elements}"


def test_an_older_snapshot_of_a_tab_is_cut_to_its_first_line_and_its_page_line():
    messages = [
        HumanMessage("go"),
        *tool_round("a", "browser_read", {"tab_id": 5}, snapshot("Read the page.")),
        *tool_round("b", "browser_click", {"tab_id": 5, "index": 2}, snapshot("Clicked.")),
    ]

    saved = prune_page_snapshots(messages)

    assert saved > 0
    assert messages[2].content == f"Read the page.\nPage: Docs — https://docs.test/\n{PRUNED_MARKER}"

    # the latest of the tab stays whole
    assert messages[4].content == snapshot("Clicked.")


def test_the_latest_snapshot_of_each_tab_stays_and_pairing_stays_valid():
    messages = [
        *tool_round("a", "browser_read", {"tab_id": 5}, snapshot("Read five.")),
        *tool_round("b", "browser_read", {"tab_id": 6}, snapshot("Read six.")),
        *tool_round("c", "browser_scroll", {"tab_id": 5}, snapshot("Scrolled five.")),
    ]

    prune_page_snapshots(messages)

    contents = [m.content for m in messages if isinstance(m, ToolMessage)]
    assert PRUNED_MARKER in contents[0]
    assert contents[1] == snapshot("Read six.")
    assert contents[2] == snapshot("Scrolled five.")

    # each call still has its result, with the same id and name
    results = [m for m in messages if isinstance(m, ToolMessage)]
    calls = [c for m in messages if isinstance(m, AIMessage) for c in m.tool_calls]
    assert [r.tool_call_id for r in results] == [c["id"] for c in calls]
    assert [r.name for r in results] == [c["name"] for c in calls]


def test_pruning_leaves_other_tools_errors_and_user_messages_alone():
    other = "x" * 500
    messages = [
        HumanMessage("question " + other),
        *tool_round("a", "browser_read", {"tab_id": 5}, "Error: the tab is gone."),
        *tool_round("b", "web_search", {"tab_id": 5}, other),
        *tool_round("c", "browser_screenshot", {"tab_id": 5}, other),
        *tool_round("d", "browser_read", {"tab_id": 5}, snapshot("Read.")),
    ]
    before = [m.content for m in messages]

    assert prune_page_snapshots(messages) == 0
    assert [m.content for m in messages] == before


def test_a_new_tab_is_known_by_the_id_its_open_result_names():
    opened = snapshot("Opened Docs (https://docs.test/) as tab 9.")
    messages = [
        *tool_round("a", "browser_open", {"url": "https://docs.test/"}, opened),
        *tool_round("b", "browser_click", {"tab_id": 9, "index": 1}, snapshot("Clicked.")),
    ]

    prune_page_snapshots(messages)

    assert PRUNED_MARKER in messages[1].content
    assert messages[3].content == snapshot("Clicked.")


def test_a_list_result_is_replaced_by_the_marker():
    messages = [
        *tool_round("a", "browser_list", {"tab_id": 5}, "1. a: one\n2. a: two\n3. a: three " + "x" * 80),
        *tool_round("b", "browser_list", {"tab_id": 5}, "1. a: one"),
    ]

    prune_page_snapshots(messages)

    assert messages[1].content == PRUNED_MARKER


def test_pruning_twice_changes_nothing_more():
    messages = [
        *tool_round("a", "browser_read", {"tab_id": 5}, snapshot("Read.")),
        *tool_round("b", "browser_read", {"tab_id": 5}, snapshot("Read again.")),
    ]
    prune_page_snapshots(messages)

    assert prune_page_snapshots(messages) == 0


def test_the_tool_loop_sends_the_pruned_history_to_the_model(monkeypatch):
    sent = []

    class Tool(BaseTool):
        name: str = "browser_read"
        description: str = "read"

        def _run(self, tab_id: int = 5) -> str:
            return snapshot("Read the page.")

    class Model:
        def __init__(self):
            self.round = 0

        def bind_tools(self, tools):
            return self

    async def stream(runnable, messages, send):
        sent.append([m.content for m in messages if isinstance(m, ToolMessage)])
        runnable.round += 1
        if runnable.round <= 2:
            return AIMessage(
                content="",
                tool_calls=[{"id": f"c{runnable.round}", "name": "browser_read", "args": {"tab_id": 5}}],
            )
        return AIMessage(content="done")

    monkeypatch.setattr(tool_loop, "stream_model", stream)

    answer = asyncio.run(
        tool_loop.run_tool_loop(
            Model(),
            [HumanMessage("go")],
            [Tool()],
            config={"configurable": {}},
            step_id="s",
        )
    )

    assert answer == "done"

    # round 3 sees the first result pruned and the second whole
    assert PRUNED_MARKER in sent[2][0]
    assert sent[2][1] == snapshot("Read the page.")


# --- the loop guard ---


def read_again(browser, times, **arguments):
    tool = BrowserReadTool(session=browser.session())
    return [run_tool(tool, tab_id=3, **arguments) for _ in range(times)]


def test_the_third_identical_result_gets_a_warning_and_the_fifth_is_an_error():
    browser = FakeBrowser(answer_by_action())

    results = read_again(browser, 5)

    assert "did not change" not in results[0]
    assert "did not change" not in results[1]
    for warned in results[2:4]:
        assert "This page did not change" in warned
        assert "browser_wait" in warned
        assert "ask_user" in warned
    assert results[4].startswith("Error:")
    assert "Stop and tell the user what is blocking you" in results[4]


def test_a_changed_page_or_another_call_starts_the_count_again():
    texts = iter(["one", "one", "two", "two", "two", "two", "two"])
    browser = FakeBrowser(lambda fields: page(text=next(texts)) if fields["action"] == "read" else page())
    session = browser.session()
    tool = BrowserReadTool(session=session)

    results = [run_tool(tool, tab_id=3) for _ in range(6)]

    # "one" twice, then "two" four times: the warning comes on the third "two" (the 5th call)
    assert not any("did not change" in result for result in results[:4])
    assert "did not change" in results[4]

    # a wait in between resets it
    run_tool(BrowserWaitTool(session=session), seconds=1)
    assert "did not change" not in run_tool(tool, tab_id=3)


def test_the_same_tool_with_other_arguments_is_not_a_repeat():
    browser = FakeBrowser(answer_by_action())
    tool = BrowserScrollTool(session=browser.session())

    results = [
        run_tool(tool, direction=direction, tab_id=3)
        for direction in ("down", "up", "down", "up", "down")
    ]

    assert not any("did not change" in result for result in results)
