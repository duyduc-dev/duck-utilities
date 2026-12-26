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
    BrowserGroupTabsTool,
    BrowserListTool,
    BrowserOpenTool,
    BrowserReadTool,
    BrowserScreenshotTool,
    BrowserTabsTool,
    BrowserTypeTool,
    BrowserUngroupTabsTool,
)
from tests.test_chat_tools import FakeModel, make_service
from tests.test_feature_flags import set_flags

RUN = "run-1"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 100
IMAGE = "data:image/png;base64," + base64.b64encode(PNG).decode()
ALL = "browser_tabs,browser_screenshot,browser_read,browser_list,browser_click,browser_type,browser_open,browser_group_tabs,browser_ungroup_tabs,browser_scroll,browser_press,browser_navigate,browser_back,browser_wait,browser_find,browser_attach,browser_detach"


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

    def session(self, conversation_id=None):
        return BrowserSession(self.registry, RUN, "alice", self.emit, conversation_id)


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

    assert set(browser.events[0]) == {"id", "run_id", "action"}


def test_a_request_that_gets_no_answer_times_out_and_is_removed():
    browser = FakeBrowser()

    with pytest.raises(BrowserError, match="did not answer within 0 seconds"):
        asyncio.run(browser.session().call("read", 0.05))

    assert browser.registry._pending == {}


def test_every_request_carries_the_run_id():
    browser = FakeBrowser(lambda fields: {"ok": True})

    asyncio.run(browser.session().call("tabs", 5))
    asyncio.run(browser.session().call("read", 5, tab_id=3))

    assert [event["run_id"] for event in browser.events] == [RUN, RUN]


def test_a_take_over_is_told_to_the_model_and_no_browser_call_is_made_again():
    browser = FakeBrowser(lambda fields: {"ok": False, "error": "user_took_over"})
    session = browser.session()

    first = run_tool(BrowserClickTool(session=session), index=1)
    second = run_tool(BrowserReadTool(session=session))
    third = run_tool(BrowserOpenTool(session=session), url="https://example.com")

    assert first.startswith("The user took over this tab.")
    assert "Stop using browser tools" in first and "ask the user what they want next" in first
    assert second == third == first
    # only the first call reached the extension
    assert len(browser.events) == 1
    assert session.took_over


def test_a_take_over_of_one_run_does_not_stop_the_next_run():
    browser = FakeBrowser(lambda fields: {"ok": False, "error": "user_took_over"})
    run_tool(BrowserClickTool(session=browser.session()), index=1)

    next_run = FakeBrowser(lambda fields: {"ok": True, "tabs": []})
    run_tool(BrowserTabsTool(session=next_run.session()))

    assert len(next_run.events) == 1


def test_a_pause_that_ran_out_asks_the_user_and_does_not_stop_the_run():
    answers = iter([{"ok": False, "error": "paused_timeout"}, {"ok": True, "tabs": []}])
    browser = FakeBrowser(lambda fields: next(answers))
    session = browser.session()

    paused = run_tool(BrowserClickTool(session=session), index=1)
    later = run_tool(BrowserTabsTool(session=session))

    assert paused.startswith("The user paused for too long")
    assert "Ask the user if you should continue" in paused
    assert not session.took_over
    assert len(browser.events) == 2
    assert not later.startswith("The user")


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


def test_the_tabs_tool_shows_the_group_of_a_tab_and_nothing_for_no_group():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "tabs": [
                {
                    "id": 3,
                    "title": "Mail",
                    "url": "https://mail.example.com",
                    "active": True,
                    "windowId": 1,
                    "groupId": 12,
                    "groupTitle": "DuckAI",
                },
                {
                    "id": 4,
                    "title": "Docs",
                    "url": "https://docs.example.com",
                    "active": False,
                    "windowId": 1,
                    "groupId": -1,
                    "groupTitle": None,
                },
                {
                    "id": 5,
                    "title": "Wiki",
                    "url": "https://wiki.example.com",
                    "active": False,
                    "windowId": 1,
                    "groupId": 13,
                    "groupTitle": None,
                },
            ],
        }
    )

    result = run_tool(BrowserTabsTool(session=browser.session()))

    assert result == (
        "- id 3 (active) [group 12: DuckAI]: Mail — https://mail.example.com\n"
        "- id 4: Docs — https://docs.example.com\n"
        "- id 5 [group 13: (no name)]: Wiki — https://wiki.example.com"
    )


def test_the_group_tool_sends_the_tabs_and_the_title_and_tells_what_was_skipped():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "groupId": 12,
            "groupTitle": "Work",
            "tabIds": [3, 4],
            "skipped": [{"tabId": 9, "reason": "no such tab"}],
        }
    )

    result = run_tool(
        BrowserGroupTabsTool(session=browser.session()),
        tab_ids=[3, 4, 9],
        title="Work",
    )

    assert browser.events[0]["action"] == "group_tabs"
    assert browser.events[0]["tab_ids"] == [3, 4, 9]
    assert browser.events[0]["title"] == "Work"
    assert result == "Grouped tabs 3, 4 in the group 'Work' (group 12). Skipped: tab 9: no such tab."


def test_the_group_tool_with_no_argument_sends_only_the_action():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "groupId": 1,
            "groupTitle": "DuckAI",
            "tabIds": [3],
            "skipped": [],
        }
    )

    run_tool(BrowserGroupTabsTool(session=browser.session()))

    assert "tab_ids" not in browser.events[0] and "title" not in browser.events[0]


def test_the_ungroup_tool_sends_the_tabs_and_a_refusal_is_an_error_text():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "tabIds": [3],
            "skipped": [],
        }
    )

    result = run_tool(BrowserUngroupTabsTool(session=browser.session()), tab_ids=[3])

    assert browser.events[0]["action"] == "ungroup_tabs" and browser.events[0]["tab_ids"] == [3]
    assert result == "Ungrouped tabs 3."

    refused = FakeBrowser(
        lambda fields: {
            "ok": False,
            "reason": "the tabs are in no group",
        }
    )
    assert run_tool(BrowserUngroupTabsTool(session=refused.session()), tab_ids=[3]) == (
        "Error: the tabs are in no group."
    )


def test_the_model_groups_tabs_and_the_frontend_gets_tab_ids_and_title(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(
        call("browser_group_tabs", "1", tab_ids=[3, 4], title="Work"),
        AIMessageChunk(content="Grouped."),
    )
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    events = asyncio.run(
        drive(
            service,
            payload(True),
            lambda data: {
                "ok": True,
                "groupId": 12,
                "groupTitle": "Work",
                "tabIds": [3, 4],
                "skipped": [],
            },
        )
    )

    request = next(
        data for name, data in events if name == "browser_request" and data["action"] != "tabs"
    )
    assert request["action"] == "group_tabs"
    assert request["tabIds"] == [3, 4] and request["title"] == "Work"
    assert [m.content for m in model.seen if isinstance(m, ToolMessage)] == [
        "Grouped tabs 3, 4 in the group 'Work' (group 12)."
    ]


def test_the_read_tool_gives_the_text():
    browser = FakeBrowser(
        lambda fields: {
            "ok": True,
            "text": "Inbox (3)",
        }
    )

    result = run_tool(BrowserReadTool(session=browser.session()), tab_id=3)

    # the text, then the elements of the same tab in the same result
    assert result.startswith("Read the page.\nInbox (3)\n\n")
    assert [event["action"] for event in browser.events] == ["read", "list"]
    assert [event["tab_id"] for event in browser.events] == [3, 3]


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

    acts = [event for event in browser.events if event["action"] in ("click", "type")]
    assert acts[0]["action"] == "click" and acts[0]["index"] == 0  # 0-based on the wire
    assert acts[1] == {
        "id": acts[1]["id"],
        "run_id": RUN,
        "action": "type",
        "index": 1,
        "text": "ducks",
        "tab_id": 9,
        "front": True,  # the first act on this tab in the run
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


def test_the_group_results_and_the_groups_of_the_tabs_reach_the_tools_through_the_endpoint():
    registry = BrowserRequests()
    client, _ = make_client(registry=registry)
    async def waiting_request_id():
        # the tool has sent its request once the registry holds it
        while not registry._pending:
            await asyncio.sleep(0.01)

        return next(iter(registry._pending))[1]

    async def answer(body):
        request_id = await waiting_request_id()
        response = await asyncio.to_thread(
            client.post,
            "/chat/browser-result",
            json={"run_id": RUN, "id": request_id, "ok": True, **body},
            headers={"X-User-Id": "alice"},
        )
        assert response.status_code == 204  # noqa: PLR2004

    async def scenario():
        session = BrowserSession(registry, RUN, "alice", lambda type_, **fields: None)

        grouping = asyncio.create_task(
            BrowserGroupTabsTool(session=session).ainvoke({"tab_ids": [3, 9], "title": "Work"})
        )
        await answer(
            {
                "groupId": 12,
                "groupTitle": "Work",
                "tabIds": [3],
                "skipped": [{"tabId": 9, "reason": "no such tab"}],
            }
        )

        grouped = await grouping  # its request is gone before the next one is made

        ungrouping = asyncio.create_task(BrowserUngroupTabsTool(session=session).ainvoke({}))
        await answer({"tabIds": [3], "skipped": []})

        ungrouped = await ungrouping

        listing = asyncio.create_task(BrowserTabsTool(session=session).ainvoke({}))
        await answer(
            {
                "tabs": [
                    {
                        "id": 3,
                        "title": "Mail",
                        "url": "https://mail.test",
                        "active": True,
                        "windowId": 1,
                        "groupId": 12,
                        "groupTitle": "Work",
                    },
                    {
                        "id": 4,
                        "title": "Docs",
                        "url": "https://docs.test",
                        "active": False,
                        "windowId": 1,
                        "groupId": -1,
                        "groupTitle": None,
                    },
                ],
            }
        )

        listed = await listing

        refused = asyncio.create_task(BrowserUngroupTabsTool(session=session).ainvoke({}))
        request_id = await waiting_request_id()
        await asyncio.to_thread(
            client.post,
            "/chat/browser-result",
            json={"run_id": RUN, "id": request_id, "ok": False, "reason": "no tab is in a group"},
            headers={"X-User-Id": "alice"},
        )

        return grouped, ungrouped, listed, await refused

    grouped, ungrouped, listed, refused = asyncio.run(scenario())

    assert grouped == "Grouped tabs 3 in the group 'Work' (group 12). Skipped: tab 9: no such tab."
    assert ungrouped == "Ungrouped tabs 3."
    assert listed == (
        "- id 3 (active) [group 12: Work]: Mail — https://mail.test\n"
        "- id 4: Docs — https://docs.test"
    )
    assert refused == "Error: no tab is in a group."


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

    assert "browser_screenshot" in model.tools and len(model.tools) == 17  # noqa: PLR2004
    request = next(
        data for name, data in events if name == "browser_request" and data["action"] != "tabs"
    )
    assert request["action"] == "read" and request["tabId"] == 5 and uuid.UUID(request["id"])
    assert "index" not in request and "text" not in request
    assert [m.content for m in model.seen if isinstance(m, ToolMessage)] == [
        "Read the page.\nhi\n\nThe page shows no element to click or type into yet."
    ]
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


OPENED = {
    "ok": True,
    "tab": {
        "id": 12,
        "title": "YouTube",
        "url": "https://www.youtube.com/",
    },
}


def test_the_open_tool_sends_the_conversation_id_as_the_reuse_key():
    browser = FakeBrowser(lambda fields: OPENED)

    run_tool(
        BrowserOpenTool(session=browser.session(conversation_id="conv-1")),
        url="https://www.youtube.com/",
    )

    assert browser.events[0]["reuse_key"] == "conv-1"
    # only the open request has it: the list that follows is of the tab, not of a conversation
    assert "reuse_key" not in browser.events[1]


@pytest.mark.parametrize("conversation_id", [None, "", "x" * 101])
def test_the_open_tool_sends_no_reuse_key_without_a_usable_conversation_id(conversation_id):
    browser = FakeBrowser(lambda fields: OPENED)

    run_tool(
        BrowserOpenTool(session=browser.session(conversation_id=conversation_id)),
        url="https://www.youtube.com/",
    )

    assert "reuse_key" not in browser.events[0]


def test_the_frontend_gets_the_reuse_key_of_the_open_request_of_a_run(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)

    def open_request(body):
        model = FakeModel(
            call("browser_open", "1", url="https://www.youtube.com/"),
            AIMessageChunk(content="Opened."),
        )
        service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))
        events = asyncio.run(drive(service, body, lambda data: OPENED))

        return next(
            data for name, data in events if name == "browser_request" and data["action"] == "open"
        )

    with_id = open_request(payload(True) | {"conversation_id": "conv-1"})
    without_id = open_request(payload(True))

    assert with_id["action"] == "open" and with_id["reuseKey"] == "conv-1"
    assert "reuseKey" not in without_id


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
    assert [event["action"] for event in browser.events] == ["open", "list", "read"]
    assert browser.events[1]["tab_id"] == 12  # the list is of the new tab, not of the old default
    assert "Page: LinkedIn — https://www.linkedin.com/feed/" in result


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


def test_a_run_with_the_default_settings_and_the_flag_gets_all_seventeen_browser_tools(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=Settings())

    asyncio.run(drive(service, payload(True), lambda data: {"ok": True}))

    browser_tools = sorted(name for name in model.tools if name.startswith("browser_"))
    assert browser_tools == sorted(ALL.split(","))
    assert len(browser_tools) == 17  # noqa: PLR2004
    assert "screenshot_url" in model.tools  # still there as the fallback


def test_the_connected_prompt_makes_the_browser_the_default_with_a_public_fallback():
    from src.agents.chat.prompts.system import BROWSER_RULES

    assert "The browser is the default" in BROWSER_RULES
    assert "Do not start with screenshot_url or fetch_url" in BROWSER_RULES
    assert "switch to screenshot_url" in BROWSER_RULES
    assert "refused" in BROWSER_RULES  # no other way round a refusal
    assert "ask the user to confirm" in BROWSER_RULES  # the click and type rules stay
    assert "already return the title and address" in BROWSER_RULES  # no list after every action
    assert "home page" in BROWSER_RULES  # open the home page and click, no guessed deep link
    assert "deep URL" in BROWSER_RULES
    assert "[truncated]" in BROWSER_RULES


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


# --- the user is brought to the tab once per run ---


def act_events(browser, *calls):
    for tool, arguments in calls:
        run_tool(tool, **arguments)

    return [event for event in browser.events if event["action"] in ("click", "type")]


def test_the_first_act_on_a_tab_in_a_run_has_front_and_the_next_ones_do_not():
    browser = FakeBrowser(lambda fields: {"ok": True})
    session = browser.session()

    events = act_events(
        browser,
        (BrowserClickTool(session=session), {"index": 1, "tab_id": 5}),
        (BrowserTypeTool(session=session), {"index": 2, "text": "x", "tab_id": 5}),
        (BrowserClickTool(session=session), {"index": 1, "tab_id": 5}),
        # another tab of the same run is a first act too
        (BrowserClickTool(session=session), {"index": 1, "tab_id": 6}),
    )

    assert [event.get("front") for event in events] == [True, None, None, True]


def test_a_new_run_starts_over_and_a_read_never_has_front():
    first = FakeBrowser(lambda fields: {"ok": True, "text": "t", "elements": []})
    second = FakeBrowser(lambda fields: {"ok": True})

    run_tool(BrowserReadTool(session=first.session()), tab_id=5)
    run_tool(BrowserClickTool(session=first.session()), index=1, tab_id=5)
    run_tool(BrowserClickTool(session=second.session()), index=1, tab_id=5)

    assert all("front" not in event for event in first.events[:2])  # the read and its list
    assert first.events[2]["front"] is True
    assert second.events[0]["front"] is True


def test_an_act_that_failed_brings_the_front_again_on_the_next_try():
    clicks = iter([{"ok": False, "error": "the user denied it"}, {"ok": True}])
    browser = FakeBrowser(
        lambda fields: next(clicks) if fields["action"] == "click" else {"ok": True}
    )
    session = browser.session()

    run_tool(BrowserClickTool(session=session), index=1, tab_id=5)
    run_tool(BrowserClickTool(session=session), index=1, tab_id=5)

    sent = [event for event in browser.events if event["action"] == "click"]
    assert [event.get("front") for event in sent] == [True, True]


def test_an_opened_tab_needs_no_front_for_its_first_click():
    browser = FakeBrowser(lambda fields: OPENED)
    session = browser.session()

    run_tool(BrowserOpenTool(session=session), url="https://www.youtube.com/")
    run_tool(BrowserClickTool(session=session), index=1, tab_id=12)
    run_tool(BrowserClickTool(session=session), index=1)  # the current tab is the opened one

    clicks = [event for event in browser.events if event["action"] == "click"]
    assert [click.get("front") for click in clicks] == [None, None]


def test_the_frontend_gets_front_on_the_first_click_of_a_run_only(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)

    async def scenario():
        model = FakeModel(
            call("browser_click", "1", index=1, tab_id=5),
            call("browser_click", "2", index=2, tab_id=5),
            AIMessageChunk(content="Done."),
        )
        service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

        return await drive(service, payload(True), lambda data: {"ok": True})

    events = asyncio.run(scenario())
    requests = [
        data
        for name, data in events
        if name == "browser_request" and data["action"] == "click"
    ]

    assert [request.get("front") for request in requests] == [True, None]


def test_the_claude_agent_route_fronts_once_per_message_and_starts_over_for_the_next():
    settings = Settings(chat_tools=ALL)
    builder = ChatToolBuilder(settings, settings.chat_tool_names)
    registry = BrowserRequests()
    sent = []

    def emit(type_, **fields):
        sent.append(fields)
        asyncio.get_running_loop().call_soon(
            registry.resolve, "run-1", "alice", fields["id"], {"ok": True}
        )

    def click_tool():
        # the tools of one message, as the MCP server calls them
        built = builder.build(
            ChatRunContext(
                config={"configurable": {"emit": emit}},
                step_id="s",
                turns=[{"role": "user", "content": "hi"}],
                run_id="run-1",
                user_id="alice",
                browser=registry,
                browser_on=True,
            )
        )
        tool = next(tool for tool in built.tools if tool.name == "browser_click")
        tool.session.emit = emit

        return tool

    async def scenario():
        message = click_tool()
        await message.ainvoke({"index": 1, "tab_id": 5})
        await message.ainvoke({"index": 2, "tab_id": 5})
        await click_tool().ainvoke({"index": 1, "tab_id": 5})

    asyncio.run(scenario())

    clicks = [event for event in sent if event["action"] == "click"]
    assert [event.get("front") for event in clicks] == [True, None, True]


def test_a_whole_run_stops_acting_after_a_take_over_and_sends_the_run_id(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(
        call("browser_click", "1", index=1),
        call("browser_click", "2", index=2),
        AIMessageChunk(content="I clicked once; what would you like next?"),
    )
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    events = asyncio.run(drive(service, payload(True), lambda data: {"ok": False, "error": "user_took_over"}))

    requests = [data for name, data in events if name == "browser_request" and data["action"] != "tabs"]
    results = [data for name, data in events if name == "tool_result"]
    # one request reached the frontend, and it names the run (the camelCase field of the event)
    assert len(requests) == 1
    assert uuid.UUID(requests[0]["runId"])
    # both calls got the same message, the second one without asking the extension
    assert len(results) == 2
    assert all("The user took over this tab." in str(result) for result in results)


def test_an_act_step_sends_why_for_the_approval_dialog_and_it_stays_optional():
    browser = FakeBrowser(lambda fields: {"ok": True, "tab": {"id": 3, "title": "T", "url": "https://a.com/"}, "elements": []})
    session = browser.session()
    why = 'Send your reply "IU EM" to San Tram'

    run_tool(BrowserClickTool(session=session), index=1, why=why)
    run_tool(BrowserTypeTool(session=session), index=1, text="hi", why="  " + why + "  ")
    run_tool(BrowserClickTool(session=session), index=1)
    run_tool(BrowserClickTool(session=session), index=1, why="x" * 400)

    acts = [event for event in browser.events if event["action"] in ("click", "type")]
    assert acts[0]["why"] == why
    assert acts[1]["why"] == why
    assert "why" not in acts[2]
    assert len(acts[3]["why"]) == 160


def test_every_act_tool_has_an_optional_why_in_its_schema():
    from src.tools.browser.chat_browser import BrowserNavigateTool, BrowserPressTool

    session = FakeBrowser().session()
    for tool in (BrowserClickTool, BrowserTypeTool, BrowserPressTool, BrowserNavigateTool, BrowserOpenTool):
        schema = tool(session=session).args_schema.model_json_schema()

        assert "why" in schema["properties"]
        assert "why" not in schema.get("required", [])
        assert "approval dialog" in schema["properties"]["why"]["description"]


def test_the_browser_rules_ask_for_why_on_risky_steps():
    from src.agents.chat.prompts.system import BROWSER_RULES

    assert "For a step that sends, posts, deletes, pays or submits, always fill 'why'" in BROWSER_RULES


def test_why_reaches_the_stream_event_of_the_web_app(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    model = FakeModel(call("browser_click", "1", index=1, why="Send the reply"), AIMessageChunk(content="ok"))
    service = make_service(monkeypatch, model, settings=Settings(chat_tools=ALL))

    events = asyncio.run(drive(service, payload(True), lambda data: {"ok": True, "tabs": [], "elements": [], "tab": {"id": 1, "title": "t", "url": "https://a.com/"}}))

    clicks = [data for name, data in events if name == "browser_request" and data["action"] == "click"]
    assert clicks[0]["why"] == "Send the reply"
