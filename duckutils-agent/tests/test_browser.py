"""The browser tools: the registry of requests, the tools, the result endpoint and a whole run."""

import asyncio
import base64
import json
import uuid
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessageChunk, ToolMessage

from src.api import deps as api_deps
from src.api.router import api_router
from src.api.routes import conversations
from src.core.config import Settings
from src.core.feature_flags import FeatureFlag
from src.llm.catalog import ModelCatalog
from src.llm.claude_agent_models import CLAUDE_AGENT_MODELS
from src.llm.fcc_admin import FccAdminClient
from src.services.chat.chat_tools import ChatRunContext, ChatToolBuilder
from src.services.chat.browser_requests import BrowserError, BrowserRequests, BrowserSession
from src.services.file_content_service import FileContentService
from src.tools.browser.chat_browser import (
    BrowserClickTool,
    BrowserListTool,
    BrowserOpenTool,
    BrowserReadTool,
    BrowserScreenshotTool,
    BrowserTabsTool,
    BrowserTypeTool,
)
from tests.test_chat_tools import FakeModel, make_service
from tests.test_feature_flags import set_flags

RUN = "run-1"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 100
IMAGE = "data:image/png;base64," + base64.b64encode(PNG).decode()
ALL = "browser_tabs,browser_screenshot,browser_read,browser_list,browser_click,browser_type,browser_open"


class FakeBrowser:
    """Stands for the frontend: it gets every `browser_request` event and answers with `respond`."""

    def __init__(self, respond=None):
        self.registry = BrowserRequests()
        self.respond = respond  # (event fields) -> result dict, or None to stay silent
        self.events: list[dict] = []

    def emit(self, type_, **fields):
        assert type_ == "browser_request"
        self.events.append(fields)
        result = self.respond(fields) if self.respond else None
        if result is not None:
            # the answer comes after the event, as a second request from the frontend
            asyncio.get_running_loop().call_soon(
                self.registry.resolve, RUN, "alice", fields["id"], result
            )

    def session(self):
        return BrowserSession(self.registry, RUN, "alice", self.emit)


def run_tool(tool, **arguments):
    return asyncio.run(tool.ainvoke(arguments))


# --- the registry ---


def test_a_request_gets_its_result_and_leaves_nothing_behind():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "text": "hello",
        }
    )

    result = asyncio.run(browser.session().call("read", 5, tab_id=7))

    assert result == {
        "ok": True,
        "text": "hello",
    }
    assert browser.events[0]["action"] == "read" and browser.events[0]["tab_id"] == 7
    assert uuid.UUID(browser.events[0]["id"])  # made by the agent
    assert browser.registry._pending == {}


def test_a_request_leaves_out_what_is_not_set():
    browser = FakeBrowser(lambda fields: {"ok": True})

    asyncio.run(browser.session().call("tabs", 5, tab_id=None, index=None))

    assert set(browser.events[0]) == {"id", "action"}


def test_a_request_that_gets_no_answer_times_out_and_is_removed():
    browser = FakeBrowser()

    with pytest.raises(BrowserError, match="did not answer within 0 seconds"):
        asyncio.run(browser.session().call("read", 0.05))

    assert browser.registry._pending == {}


def test_a_refusal_of_the_browser_is_an_error():
    browser = FakeBrowser(
        lambda fields: {
            "ok": False,
            "error": "the tab is closed",
        }
    )

    with pytest.raises(BrowserError, match="the tab is closed"):
        asyncio.run(browser.session().call("read", 5))


def test_only_the_user_of_the_run_can_answer_and_only_once():
    async def scenario():
        registry = BrowserRequests()
        task = asyncio.create_task(registry.request(RUN, "alice", lambda *a, **k: None, "tabs", 5))
        await asyncio.sleep(0)
        (key,) = registry._pending
        request_id = key[1]

        assert not registry.resolve(RUN, "bob", request_id, {"ok": True})  # another user
        assert not registry.resolve("run-2", "alice", request_id, {"ok": True})  # another run
        assert not registry.resolve(RUN, "alice", "unknown", {"ok": True})
        assert registry.resolve(RUN, "alice", request_id, {"ok": True})
        assert not registry.resolve(RUN, "alice", request_id, {"ok": True})  # already answered
        return await task

    assert asyncio.run(scenario()) == {"ok": True}


def test_the_end_of_a_run_releases_what_waits():
    async def scenario():
        registry = BrowserRequests()
        task = asyncio.create_task(registry.request(RUN, "alice", lambda *a, **k: None, "tabs", 5))
        other = asyncio.create_task(
            registry.request("run-2", "alice", lambda *a, **k: None, "tabs", 0.05)
        )
        await asyncio.sleep(0)
        registry.clear_run(RUN)
        with pytest.raises(BrowserError, match="run has ended"):
            await task
        with pytest.raises(BrowserError, match="did not answer"):
            await other  # the other run is not touched
        assert registry._pending == {}

    asyncio.run(scenario())


# --- the tools ---


def test_the_tabs_tool_lists_the_tabs():
    tabs = [
        {
            "id": 3,
            "title": "Mail",
            "url": "https://mail.example.com",
            "active": True,
        },
        {
            "id": 4,
            "title": "Docs",
            "url": "https://docs.example.com",
            "active": False,
        },
    ]
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "tabs": tabs,
        }
    )

    result = run_tool(BrowserTabsTool(session=browser.session()))

    assert result == (
        "- id 3 (active): Mail — https://mail.example.com\n- id 4: Docs — https://docs.example.com"
    )
    assert browser.events[0]["action"] == "tabs"


def test_the_read_tool_gives_the_text():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "text": "Inbox (3)",
        }
    )

    assert run_tool(BrowserReadTool(session=browser.session()), tab_id=3) == "Inbox (3)"
    assert browser.events[0]["tab_id"] == 3


def test_the_list_tool_numbers_the_elements_and_click_and_type_send_that_number():
    elements = [
        {
            "tag": "button",
            "label": "Search",
        },
        {
            "tag": "input",
            "label": "Query",
        },
    ]
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "elements": elements,
            "text": "",
        }
    )
    session = browser.session()

    assert run_tool(BrowserListTool(session=session)) == "1. button: Search\n2. input: Query"
    run_tool(BrowserClickTool(session=session), index=1)
    run_tool(BrowserTypeTool(session=session), index=2, text="ducks", tab_id=9)

    assert (
        browser.events[1]["action"] == "click" and browser.events[1]["index"] == 0
    )  # 0-based on the wire
    assert browser.events[2] == {
        "id": browser.events[2]["id"],
        "action": "type",
        "index": 1,
        "text": "ducks",
        "tab_id": 9,
    }


def test_click_and_type_wait_for_the_approval_longer_than_a_read():
    session = FakeBrowser().session()

    assert BrowserReadTool(session=session).metadata["timeout_seconds"] == 70
    assert BrowserClickTool(session=session).metadata["timeout_seconds"] == 190
    assert BrowserTypeTool(session=session).timeout_seconds == 180


@pytest.mark.parametrize(
    ("tool", "arguments"),
    [
        (BrowserTabsTool, {}),
        (BrowserReadTool, {}),
        (BrowserListTool, {}),
        (BrowserClickTool, {"index": 1}),
        (
            BrowserTypeTool,
            {
                "index": 1,
                "text": "x",
            },
        ),
    ],
)
def test_a_browser_that_does_not_answer_is_an_error_text_not_an_exception(tool, arguments):
    browser = FakeBrowser()

    result = run_tool(tool(session=browser.session(), timeout_seconds=0), **arguments)

    assert result.startswith("Error: the browser did not answer")
    assert browser.registry._pending == {}


def test_a_browser_that_says_not_ok_is_an_error_text():
    browser = FakeBrowser(
        lambda fields: {
            "ok": False,
            "error": "the user denied it",
        }
    )

    assert run_tool(BrowserClickTool(session=browser.session()), index=2) == (
        "Error: the user denied it."
    )
    assert run_tool(BrowserReadTool(session=browser.session())) == "Error: the user denied it."


def screenshot_tool(result):
    uploads, delivered = [], []

    class Files(FileContentService):
        async def upload(self, content, **fields):
            uploads.append({"size": len(content), **fields})

    browser = FakeBrowser(lambda fields: result)
    tool = BrowserScreenshotTool(
        session=browser.session(), files=Files(Settings()), on_file=delivered.append
    )
    return tool, uploads, delivered


def test_the_screenshot_is_saved_and_handed_to_the_reply():
    tool, uploads, delivered = screenshot_tool(
        {
            "ok": True,
            "image": IMAGE,
            "tab": {
                "id": 3,
                "title": "Mail",
                "url": "https://mail.example.com/x",
            },
        }
    )

    result = run_tool(tool)

    assert result["status"] == "completed"
    assert "attached to this reply" in result["note"]
    assert "browser_read" in result["note"]  # the picture shows the user; the model reads the text
    assert result["model_images"][0]["data"] == base64.b64encode(PNG).decode()
    assert uploads[0]["size"] == len(PNG)
    assert uploads[0]["bucket"] == "chat-attachments" and uploads[0]["content_type"] == "image/png"
    assert delivered == [
        {
            "file_name": "screenshot-mail-example-com.png",
            "path": uploads[0]["name"],
            "content_type": "image/png",
        }
    ]


@pytest.mark.parametrize(
    "image",
    [
        None,
        "data:image/jpeg;base64,AAAA",
        "data:image/png;base64,!!!not base64",
        "data:image/png;base64," + base64.b64encode(b"<html>").decode(),
    ],
)
def test_a_screenshot_that_is_not_a_png_is_an_error_text(image):
    tool, uploads, delivered = screenshot_tool(
        {
            "ok": True,
            "image": image,
        }
    )

    assert run_tool(tool).startswith("Error: the browser did not return")
    assert uploads == [] and delivered == []


def test_a_screenshot_that_times_out_is_an_error_text():
    browser = FakeBrowser()
    tool = BrowserScreenshotTool(
        session=browser.session(),
        files=FileContentService(Settings()),
        on_file=lambda file: None,
        timeout_seconds=0,
    )

    assert run_tool(tool).startswith("Error: the browser did not answer")


# --- the endpoint ---


def make_client(monkeypatch=None, registry=None):
    registry = registry or BrowserRequests()
    service = SimpleNamespace(
        submit_browser_result=lambda user, run, request_id, result: registry.resolve(
            run, user, request_id, result
        )
    )
    app = FastAPI()
    app.include_router(conversations.router)
    app.dependency_overrides[api_deps.get_chat_run_service] = lambda: service
    return TestClient(app), registry


def test_the_result_endpoint_answers_204_to_the_owner_and_404_to_anyone_else():
    registry = BrowserRequests()
    client, _ = make_client(registry=registry)

    async def scenario():
        task = asyncio.create_task(registry.request(RUN, "alice", lambda *a, **k: None, "tabs", 5))
        await asyncio.sleep(0)
        request_id = next(iter(registry._pending))[1]
        body = {
            "run_id": RUN,
            "id": request_id,
            "ok": True,
            "tabs": [
                {
                    "id": 1,
                    "title": "A",
                    "url": "https://a.test",
                    "active": True,
                }
            ],
        }
        # the endpoint is sync: run it where the loop is not blocked
        bob = await asyncio.to_thread(
            client.post, "/chat/browser-result", json=body, headers={"X-User-Id": "bob"}
        )
        anonymous = await asyncio.to_thread(client.post, "/chat/browser-result", json=body)
        wrong_run = await asyncio.to_thread(
            client.post,
            "/chat/browser-result",
            json={**body, "run_id": "other"},
            headers={"X-User-Id": "alice"},
        )
        unknown = await asyncio.to_thread(
            client.post,
            "/chat/browser-result",
            json={**body, "id": "nope"},
            headers={"X-User-Id": "alice"},
        )
        alice = await asyncio.to_thread(
            client.post, "/chat/browser-result", json=body, headers={"X-User-Id": "alice"}
        )
        again = await asyncio.to_thread(
            client.post, "/chat/browser-result", json=body, headers={"X-User-Id": "alice"}
        )
        return await task, [bob, anonymous, wrong_run, unknown, alice, again]

    result, responses = asyncio.run(scenario())

    assert [r.status_code for r in responses] == [404, 400, 404, 404, 204, 404]
    assert responses[4].content == b""
    assert result["tabs"] == [
        {
            "id": 1,
            "title": "A",
            "url": "https://a.test",
            "active": True,
        }
    ]
    assert "run_id" not in result and "id" not in result


def test_the_result_endpoint_refuses_a_bad_body():
    client, _ = make_client()
    alice = {"X-User-Id": "alice"}

    for bad in (
        {
            "run_id": RUN,
            "id": "x",
        },
        {
            "run_id": RUN,
            "id": "x",
            "ok": "maybe",
        },
        {
            "id": "x",
            "ok": True,
        },
    ):
        assert (
            client.post("/chat/browser-result", content=json.dumps(bad), headers=alice).status_code
            == 422
        )


def test_the_result_endpoint_is_behind_the_api_key(monkeypatch):
    monkeypatch.setattr(
        api_deps, "get_settings", lambda: SimpleNamespace(internal_api_key="secret")
    )
    app = FastAPI()
    app.include_router(api_router)

    response = TestClient(app).post("/chat/browser-result", json={})

    assert response.status_code == 401


# --- a whole run ---


def call(name, call_id, **args):
    return AIMessageChunk(
        content="",
        tool_calls=[
            {
                "name": name,
                "args": args,
                "id": call_id,
            }
        ],
    )


def payload(connected):
    return {
        "messages": [
            {
                "role": "user",
                "content": "what is in my tab?",
            }
        ],
        "browser_connected": connected,
    }


async def drive(service, body, respond):
    run_id = uuid.uuid4()
    queue = await service.start("alice", run_id, body)
    events = []
    while (item := await asyncio.wait_for(queue.get(), 10)) is not None:
        events.append(item)
        if item[0] == "browser_request":
            result = respond(item[1])
            assert service.submit_browser_result("alice", str(run_id), item[1]["id"], result)
    return events


def test_the_model_reads_a_tab_through_the_frontend(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(call("browser_read", "1", tab_id=5), AIMessageChunk(content="It says hi."))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    events = asyncio.run(
        drive(
            service,
            payload(True),
            lambda data: {
                "ok": True,
                "text": "hi",
            },
        )
    )

    assert "browser_screenshot" in model.tools and len(model.tools) == 7
    request = next(data for name, data in events if name == "browser_request")
    assert request["action"] == "read" and request["tabId"] == 5 and uuid.UUID(request["id"])
    assert "index" not in request and "text" not in request
    assert [m.content for m in model.seen if isinstance(m, ToolMessage)] == ["hi"]
    assert any(name == "delta" and data["text"] == "It says hi." for name, data in events)
    assert service.browser._pending == {}


def test_without_the_extension_the_model_has_no_browser_tools(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(AIMessageChunk(content="I cannot see your browser."))
    service = make_service(
        monkeypatch,
        model,
        settings=Settings(chat_tools=f"calculator,{ALL}"),
    )

    asyncio.run(drive(service, payload(False), lambda data: {"ok": True}))

    assert model.tools == ["calculator"]
    assert "browser_tools" not in str(model.seen[0].content)


def test_with_the_extension_the_prompt_has_the_rules(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    asyncio.run(drive(service, payload(True), lambda data: {"ok": True}))

    assert "<browser_tools>" in str(model.seen[0].content)


def test_a_run_that_ends_while_a_request_waits_leaves_nothing(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(call("browser_tabs", "1"), AIMessageChunk(content="done"))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    async def scenario():
        run_id = uuid.uuid4()
        queue = await service.start("alice", run_id, payload(True))
        event_name = None
        while event_name != "browser_request":
            event_name, _ = await asyncio.wait_for(queue.get(), 10)
        await service.cancel("alice", str(run_id))  # the stream is closed: the run is stopped
        assert service.browser._pending == {}

    asyncio.run(scenario())


@pytest.mark.parametrize("index", [0, -3])
def test_an_element_number_below_one_is_an_error_text_and_sends_nothing(index):
    browser = FakeBrowser(lambda fields: {"ok": True})

    result = run_tool(BrowserClickTool(session=browser.session()), index=index)

    assert result.startswith("Error: the number of an element starts at 1")
    assert browser.events == []


def test_the_open_tool_sends_the_url_and_names_the_new_tab():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "tab": {
                "id": 12,
                "title": "YouTube",
                "url": "https://www.youtube.com/",
            },
        }
    )
    tool = BrowserOpenTool(session=browser.session())

    result = run_tool(tool, url="https://www.youtube.com/")

    assert result.startswith("Opened YouTube (https://www.youtube.com/) as tab 12")
    assert browser.events[0]["action"] == "open"
    assert browser.events[0]["url"] == "https://www.youtube.com/"
    assert "tab_id" not in browser.events[0]  # the extension makes the new tab the default
    assert tool.metadata["timeout_seconds"] == 190  # the user approves it, like click and type


def test_the_open_tool_gives_the_elements_of_the_page_it_opened():
    def respond(fields):
        tab = {"id": 12, "title": "LinkedIn", "url": "https://www.linkedin.com/feed/"}
        if fields["action"] == "list":
            return {
                "ok": True,
                "tab": tab,
                "elements": [
                    {"tag": "button", "label": "Me"},
                    {"tag": "a", "label": "Jobs"},
                ],
            }
        return {"ok": True, "tab": tab}

    browser = FakeBrowser(respond)

    result = run_tool(
        BrowserOpenTool(session=browser.session()),
        url="https://www.linkedin.com/",
    )

    assert "1. button: Me" in result
    assert "2. a: Jobs" in result
    assert [event["action"] for event in browser.events] == ["open", "list"]
    assert browser.events[1]["tab_id"] == 12  # the list is of the new tab, not of the old default


def test_the_open_tool_still_succeeds_when_the_page_cannot_be_listed():
    def respond(fields):
        if fields["action"] == "list":
            return {"ok": False, "error": "the page is not ready"}
        return {"ok": True, "tab": {"id": 12, "title": "Slow", "url": "https://slow.example/"}}

    browser = FakeBrowser(respond)

    result = run_tool(BrowserOpenTool(session=browser.session()), url="https://slow.example/")

    assert result.startswith("Opened Slow (https://slow.example/) as tab 12")
    assert "browser_list" in result


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "javascript:alert(1)",
        "chrome://settings",
        "ftp://example.com/x",
        "https://",
    ],
)
def test_the_open_tool_refuses_what_is_not_a_web_address(url):
    browser = FakeBrowser(lambda fields: {"ok": True})

    result = run_tool(BrowserOpenTool(session=browser.session()), url=url)

    assert result == "Error: only http and https addresses can be opened."
    assert browser.events == []


def test_the_open_tool_errors_are_text():
    silent = FakeBrowser()
    refused = FakeBrowser(lambda fields: {"ok": False, "error": "the user denied it"})

    assert run_tool(
        BrowserOpenTool(session=silent.session(), timeout_seconds=0),
        url="https://example.com/",
    ).startswith("Error: the browser did not answer")
    assert (
        run_tool(BrowserOpenTool(session=refused.session()), url="https://example.com/")
        == "Error: the user denied it."
    )


def test_a_run_with_the_default_settings_and_the_flag_gets_all_seven_browser_tools(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=Settings())

    asyncio.run(drive(service, payload(True), lambda data: {"ok": True}))

    browser_tools = sorted(name for name in model.tools if name.startswith("browser_"))
    assert browser_tools == sorted(ALL.split(","))
    assert len(browser_tools) == 7
    assert "screenshot_url" in model.tools  # still there as the fallback


def test_the_connected_prompt_makes_the_browser_the_default_with_a_public_fallback():
    from src.agents.chat.prompts.system import BROWSER_RULES

    assert "The browser is the default" in BROWSER_RULES
    assert "Do not start with screenshot_url or fetch_url" in BROWSER_RULES
    assert "switch to screenshot_url" in BROWSER_RULES
    assert "refused" in BROWSER_RULES  # no other way round a refusal
    assert "ask the user to confirm" in BROWSER_RULES  # the click and type rules stay
    assert "browser_list before browser_click" in BROWSER_RULES
    assert "home page" in BROWSER_RULES  # open the home page and click, no guessed deep link
    assert "deep URL" in BROWSER_RULES
    assert "every click" in BROWSER_RULES


def run_prompt(monkeypatch, *, connected, settings):
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=settings)

    asyncio.run(drive(service, payload(connected), lambda data: {"ok": True}))

    return str(model.seen[0].content)


def test_a_run_without_the_extension_gets_the_install_block_with_the_setting(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    guide = "Get it from https://example.test/ext, then reload."
    settings = Settings(
        chat_tools=f"fetch_url,screenshot_url,{ALL}",
        browser_extension_install_guide=guide,
    )

    prompt = run_prompt(monkeypatch, connected=False, settings=settings)

    assert "<browser_not_connected>" in prompt and guide in prompt
    assert "still try screenshot_url" in prompt and "do not repeat it" in prompt
    assert "<browser_tools>" not in prompt


def test_a_run_with_the_extension_does_not_get_the_install_block(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    settings = Settings(chat_tools=f"fetch_url,screenshot_url,{ALL}")

    prompt = run_prompt(monkeypatch, connected=True, settings=settings)

    assert "<browser_tools>" in prompt
    assert "<browser_not_connected>" not in prompt


def test_the_install_guide_has_a_default_and_no_invented_store_link(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    default = Settings().browser_extension_install_guide

    assert default == "Install the DuckAI browser extension, then reload this page."
    prompt = run_prompt(monkeypatch, connected=False, settings=Settings())
    assert default in prompt and "chrome.google.com" not in prompt


def test_a_chat_without_page_tools_gets_no_install_block(monkeypatch):
    prompt = run_prompt(monkeypatch, connected=False, settings=Settings(chat_tools="calculator"))

    assert "<browser_not_connected>" not in prompt


def test_the_browser_tools_are_off_unless_the_flag_turns_them_on(monkeypatch):
    # flag off: the extension is connected, yet no browser tool and no browser prompt block
    set_flags(monkeypatch)
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=f"calculator,{ALL}"))
    asyncio.run(drive(service, payload(True), lambda data: {"ok": True}))

    assert model.tools == ["calculator"]
    system = str(model.seen[0].content)
    assert "<browser_tools>" not in system and "<browser_not_connected>" not in system


def test_every_browser_call_is_logged_with_its_error_and_no_page_text(capsys):
    from structlog.testing import capture_logs

    def respond(fields):
        if fields["action"] == "click":
            return {"ok": False, "error": "blocked by the extension"}
        return {"ok": True, "tab": {"id": 3, "title": "Home", "url": "https://a.example/"}, "text": "SECRET PAGE"}

    browser = FakeBrowser(respond)

    with capture_logs() as logs:
        run_tool(BrowserOpenTool(session=browser.session()), url="https://a.example/")
        run_tool(BrowserClickTool(session=browser.session()), index=2)

    calls = [log for log in logs if log["event"] == "browser_call"]
    assert [(c["tool"], c["ok"]) for c in calls] == [("browser_open", True), ("browser_click", False)]
    assert calls[0]["url"] == "https://a.example/"
    assert calls[1]["index"] == 2
    assert calls[1]["error"] == "Error: blocked by the extension."
    assert "elapsed_ms" in calls[1]
    assert "SECRET PAGE" not in str(calls)


def real_catalog(monkeypatch):
    """The catalog the app builds, offering every model (all the model keys are set)."""
    keys = {"MODEL_SONNET", "MODEL_FABLE", "MODEL_OPUS", "MODEL_HAIKU"}

    async def all_keys(self):
        return keys

    monkeypatch.setattr(FccAdminClient, "set_model_keys", all_keys)

    return ModelCatalog.from_settings()


def test_every_model_of_the_catalog_gets_the_browser_tools_when_the_extension_is_connected(
    monkeypatch,
):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    catalog = real_catalog(monkeypatch)
    model_ids = [model.id for model in asyncio.run(catalog.models())]
    assert len(model_ids) == 4  # noqa: PLR2004 (Duck Mini, Duck, Duck Pro, Duck Max)

    for model_id in model_ids:
        model = FakeModel(AIMessageChunk(content="ok"))
        service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))
        service.llm.catalog = catalog
        body = payload(True) | {"model_id": model_id}

        asyncio.run(drive(service, body, lambda data: {"ok": True}))

        assert sorted(model.tools) == sorted(ALL.split(",")), model_id
        assert "<browser_tools>" in str(model.seen[0].content), model_id


def test_the_tools_of_the_claude_agent_route_have_the_browser_tools_too(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    settings = Settings(chat_tools=ALL)

    for model in CLAUDE_AGENT_MODELS:
        # the same context the Claude route builds in reply_service: no `can_call_tools` given
        built = ChatToolBuilder(settings, settings.chat_tool_names).build(
            ChatRunContext(
                config={},
                step_id="s",
                turns=[{"role": "user", "content": "hi"}],
                run_id="run-1",
                user_id="alice",
                browser=BrowserRequests(),
                browser_on=True,
            )
        )

        assert sorted(tool.name for tool in built.tools) == sorted(ALL.split(",")), model.id
