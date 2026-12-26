"""The tools of a run are made in one place: the same names as the normal loop always had."""

import pytest

from src.core.config import Settings
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.chat.browser_requests import BrowserRequests
from src.services.chat.chat_tools import ChatRunContext, ChatToolBuilder
from src.services.file_content_service import FileContentService
from tests.test_chat_attachments import attachment

ORDINARY = {
    "current_time",
    "calculator",
    "web_search",
    "fetch_url",
    "view_page",
    "screenshot_url",
    "create_artifact",
    "create_file",
    "ask_user",
    "generate_image",
    "ask_illustrator",
    "ask_expert",
    "load_skill",
}
MEMORY = {"documents": [], "search_chats": True}
ARTIFACTS = {
    "items": [{"id": "a1", "title": "Notes", "version": 1, "content": "text"}],
    "focused_id": None,
    "selection": None,
}
PDF = attachment("paper.pdf", "file", "application/pdf")
TURN = {"role": "user", "content": "hi"}


def tool_names(settings=None, **context) -> set[str]:
    settings = settings or Settings()
    builder = ChatToolBuilder(
        settings,
        settings.chat_tool_names,
        ChatAttachmentReader(FileContentService(settings)),
    )
    run = ChatRunContext(
        config={},
        step_id="s",
        turns=context.pop("turns", [TURN]),
        run_id="run",
        user_id="alice",
        **context,
    )

    return {tool.name for tool in builder.build(run).tools}


def test_a_plain_run_has_the_ordinary_tools():
    assert tool_names() == ORDINARY


@pytest.mark.parametrize(
    ("context", "added"),
    [
        ({"artifacts": ARTIFACTS}, {"read_artifact", "update_artifact"}),
        ({"turns": [{**TURN, "attachments": [PDF]}]}, {"read_attachment", "translate_pdf"}),
        ({"memory": MEMORY}, {"read_memory", "save_memory", "delete_memory", "search_chats"}),
        (
            {"browser": BrowserRequests(), "browser_on": True},
            {
                "browser_tabs",
                "browser_open",
                "browser_read",
                "browser_list",
                "browser_screenshot",
                "browser_click",
                "browser_type",
                "browser_group_tabs",
                "browser_ungroup_tabs",
                "browser_scroll",
                "browser_press",
                "browser_navigate",
                "browser_back",
                "browser_wait",
                "browser_find",
                "browser_attach",
                "browser_detach",
            },
        ),
    ],
)
def test_a_context_adds_its_tools(context, added):
    assert tool_names(**context) == ORDINARY | added


def test_a_model_that_cannot_call_tools_gets_no_subagents_memory_or_browser():
    names = tool_names(
        memory=MEMORY,
        browser=BrowserRequests(),
        browser_on=True,
        can_call_tools=False,
    )

    assert names == ORDINARY - {"ask_expert", "ask_illustrator"}


def test_a_tool_the_settings_switch_off_stays_off():
    names = tool_names(Settings(chat_tools="calculator,web_search"), memory=MEMORY)

    assert names == {"calculator", "web_search"}


def test_the_catalogue_has_every_tool_whatever_the_run():
    settings = Settings()
    builder = ChatToolBuilder(
        settings, settings.chat_tool_names, ChatAttachmentReader(FileContentService(settings))
    )

    assert {tool.name for tool in builder.catalogue()} == set(settings.chat_tool_names)
