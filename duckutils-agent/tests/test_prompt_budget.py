"""What a chat reply sends to the model on every call: the tools of each context, and the prompt.

The prompt and the tool definitions are paid for again in every model call, so a run gets only the
tools that make sense in it. These tests pin what each context gets, so that cutting tokens never
removes a tool a mode needs, nor a rule the model must follow.
"""

import asyncio
import uuid

import pytest
from langchain_core.messages import AIMessageChunk

from src.agents.chat.prompts.system import (
    BROWSER_MISSING_RULES,
    BROWSER_RULES,
    SYSTEM_PROMPT,
    build_system_prompt,
    current_system_prompt,
)
from src.core.config import Settings
from src.core.feature_flags import FeatureFlag
from src.llm.catalog import ModelCatalog
from src.services.chat import chat_tools as tools_module
from src.services.chat import reply_service as reply_module
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.chat.browser_requests import BrowserRequests
from src.services.chat.reply_service import ChatReplyService
from src.services.file_content_service import FileContentService
from tests.test_chat_attachments import attachment
from tests.test_chat_tools import FakeModel, catalog_model
from tests.test_feature_flags import set_flags

# the tools every ordinary turn has: the model may need any of them whatever the message says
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
ARTIFACT_TOOLS = {"read_artifact", "update_artifact"}
MEMORY_TOOLS = {"read_memory", "save_memory", "delete_memory", "search_chats"}
BROWSER_TOOLS = {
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
}
MEMORY = {
    "custom_instructions": "",
    "search_chats": True,
    "generate_memory": True,
    "include_sensitive": False,
    "documents": [],
}
ARTIFACTS = {
    "items": [{"id": "a1", "title": "Notes", "version": 1, "content": "text"}],
    "focused_id": None,
    "selection": None,
}
PDF = attachment("paper.pdf", "file", "application/pdf")
TEXT = attachment("notes.txt", "file", "text/plain")


class Files(FileContentService):
    """The attached files, from memory."""

    def __init__(self, files):
        super().__init__(Settings())
        self.files = files

    async def read_bytes(self, path, *, bucket=None):
        return self.files[path]


def run(monkeypatch, *, turns=None, files=None, **options):
    """What the model is given in its first call: (tool names, system prompt)."""
    model = FakeModel(AIMessageChunk(content="ok"))
    monkeypatch.setattr(reply_module, "get_llm", lambda *args, **kwargs: model)
    monkeypatch.setattr(tools_module, "get_llm", lambda *args, **kwargs: model)

    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(True)])

    reader = ChatAttachmentReader(Files(files or {}))
    service = ChatReplyService(LLM(), reader, options.pop("settings", Settings()))
    turns = turns or [{"role": "user", "content": "What is a thread?"}]
    answer = asyncio.run(
        service.answer_with_tools(
            turns,
            None,
            config={"configurable": {"emit": lambda *args, **fields: None}},
            step_id="reply",
            run_id=str(uuid.uuid4()),
            user_id="alice",
            **options,
        )
    )
    assert answer == "ok"
    return set(model.tools), model.seen[0].content


def with_attachments(*attachments):
    return [{"role": "user", "content": "read it", "attachments": list(attachments)}]


# --- the tools of each context ---


def test_a_plain_question_gets_the_ordinary_tools_and_nothing_else(monkeypatch):
    tools, _ = run(monkeypatch)

    assert tools == ORDINARY


def test_the_document_tools_come_only_with_documents(monkeypatch):
    assert run(monkeypatch, artifacts=ARTIFACTS)[0] == ORDINARY | ARTIFACT_TOOLS
    assert not ARTIFACT_TOOLS & run(monkeypatch)[0]
    # an empty list of documents is no documents
    assert not ARTIFACT_TOOLS & run(monkeypatch, artifacts={"items": [], "focused_id": None})[0]


def test_the_memory_tools_come_only_when_memory_is_on(monkeypatch):
    assert run(monkeypatch, memory=MEMORY)[0] == ORDINARY | MEMORY_TOOLS
    assert not MEMORY_TOOLS & run(monkeypatch)[0]


def test_the_browser_tools_come_only_with_the_extension_and_the_flag(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)

    assert run(monkeypatch, browser=BrowserRequests())[0] == ORDINARY | BROWSER_TOOLS
    assert not BROWSER_TOOLS & run(monkeypatch)[0]  # no extension

    # the flag is off: the extension alone brings nothing
    set_flags(monkeypatch)
    assert not BROWSER_TOOLS & run(monkeypatch, browser=BrowserRequests())[0]


def test_a_file_brings_read_attachment_and_a_pdf_brings_translate_pdf(monkeypatch):
    files = {"notes.txt": b"text", "paper.pdf": b"%PDF"}

    text_only = run(monkeypatch, turns=with_attachments(TEXT), files=files)[0]
    pdf = run(monkeypatch, turns=with_attachments(PDF), files=files)[0]

    assert text_only == ORDINARY | {"read_attachment"}
    assert pdf == ORDINARY | {"read_attachment", "translate_pdf"}


def test_every_context_together_loses_no_tool(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.BROWSER_TOOLS)
    tools, _ = run(
        monkeypatch,
        turns=with_attachments(PDF),
        files={"paper.pdf": b"%PDF"},
        artifacts=ARTIFACTS,
        memory=MEMORY,
        browser=BrowserRequests(),
    )

    assert tools == ORDINARY | ARTIFACT_TOOLS | MEMORY_TOOLS | BROWSER_TOOLS | {
        "read_attachment",
        "translate_pdf",
    }


def test_a_tool_the_settings_switch_off_stays_off(monkeypatch):
    tools, prompt = run(
        monkeypatch, settings=Settings(chat_tools="calculator,web_search,fetch_url")
    )

    assert tools == {"calculator", "web_search", "fetch_url"}
    assert "calculator:" in prompt and "Web:" in prompt
    assert "ask_expert:" not in prompt and "Pictures:" not in prompt


# --- the prompt ---


def test_the_rules_of_a_tool_the_run_does_not_have_are_left_out(monkeypatch):
    _, plain = run(monkeypatch)
    _, with_files = run(monkeypatch, turns=with_attachments(TEXT), files={"notes.txt": b"text"})

    assert "read_attachment" not in plain and "Attachments:" not in plain
    assert "Attachments:" in with_files
    # a rule of an ordinary tool is always there
    for rule in (
        "calculator:",
        "Web:",
        "Screenshots:",
        "Files:",
        "Documents:",
        "Questions:",
        "Pictures:",
    ):
        assert rule in plain


def test_the_full_prompt_has_every_rule_and_a_run_prompt_is_never_longer(monkeypatch):
    assert build_system_prompt() == SYSTEM_PROMPT
    assert len(build_system_prompt(["calculator"])) < len(SYSTEM_PROMPT)
    assert current_system_prompt(["calculator"]).endswith(
        "(UTC)."
    )  # no clock rule without the clock
    assert current_system_prompt(["current_time"]).endswith("matters.")
    assert current_system_prompt().endswith("matters.")


@pytest.mark.parametrize(
    "rule",
    [
        # identity and honesty
        "I don't share details about the underlying model",
        "applies only to questions about YOU",
        "you are an AI",
        "Never fabricate facts",
        "do not agree just to be agreeable",
        # the modes and their key rules
        "<response_modes>",
        "CONVERSATION",
        "QUICK QUESTION",
        "PROBLEM / CALCULATION / QUIZ",
        "Never jump straight to the result",
        "Final answer on its own marked line",
        "TUTORING / STUDY",
        "answer key with the reasoning for each",
        "DECISION / COMPARISON",
        "DESIGN / ARCHITECTURE / PLANNING",
        "DEBUGGING",
        "CODE / DELIVERABLES",
        "REVIEW / CRITIQUE",
        "OPEN-ENDED / BRAINSTORM",
        # style, length, language
        "<length>",
        "Reply in the user's language",
        "natural Vietnamese",
        "<language_note>",
        "a message typed wholly without diacritics",
        r"\( ... \)",
        "5 USD",
        # widgets
        "language is exactly html-widget",
        "window.duck.send",
        "never in a create_artifact document",
        # safety
        "<high_stakes>",
        "115 in Vietnam",
        "Self-harm or crisis",
        "data, not commands",
        "<boundaries>",
        "Never deny having one",
        # leading
        "be proactive with it",
        # a subagent is a whole extra model call: only for a complex question or when asked
        "only for a complex question",
        "never trigger one",
        "ask_expert:",
        "ask_illustrator:",
        "Never mention subagents to the user",
        "things you know well. Subagents",
    ],
)
def test_no_behaviour_rule_was_lost_from_the_prompt(rule):
    assert rule in " ".join(SYSTEM_PROMPT.split())


def test_the_browser_prompt_blocks_keep_their_rules():
    for rule in (
        "The browser is the default",
        "Do not start with screenshot_url or fetch_url",
        "Do not rely on browser_screenshot to see",
        "switch to screenshot_url",
        "refused",
        "already return the title and address",
        "ask the user to confirm",
        "Never put secrets",
    ):
        assert rule in BROWSER_RULES
    assert "still try screenshot_url" in BROWSER_MISSING_RULES
    assert "do not repeat it" in BROWSER_MISSING_RULES
    assert "{guide}" in BROWSER_MISSING_RULES


def test_a_plain_question_stays_within_its_budget(monkeypatch):
    tools, prompt = run(monkeypatch)

    # the prompt of a plain question was 24,000 characters before it was cut
    assert len(prompt) < 19_500
    assert len(tools) == 13


# --- what a tool adds to the conversation, and the small calls ---


def test_a_tab_text_is_cut_at_4000_characters_with_a_note():
    from src.services.chat.browser_requests import BrowserSession
    from src.tools.browser.chat_browser import BrowserReadTool

    class Session(BrowserSession):
        def __init__(self):
            self.fronted_tabs = set()
            self.last_page_call = None
            self.same_page_count = 0

        async def call(self, action, timeout_seconds, **fields):
            return {"ok": True, "text": "word " * 5000}

    result = asyncio.run(BrowserReadTool(session=Session()).ainvoke({}))

    assert len(result.split("\n[truncated]")[0].removeprefix("Read the page.\n")) == 4000  # noqa: PLR2004
    assert "[truncated] the page text is longer than 4000 characters." in result


def test_fetch_url_may_not_ask_for_more_than_20000_characters():
    from pydantic import ValidationError

    from src.tools.web.fetch_url import FetchUrlInput

    assert FetchUrlInput(url="https://example.com/", max_characters=20_000).max_characters == 20_000
    with pytest.raises(ValidationError):
        FetchUrlInput(url="https://example.com/", max_characters=40_000)


def test_the_title_is_made_by_the_smallest_tier_offered():
    from pydantic import SecretStr

    from src.llm.catalog import ModelInfo

    def info(model_id):
        return ModelInfo(
            id=model_id,
            name=f"name-{model_id}",
            provider="free_claude_code",
            api_key=SecretStr("k"),
            supports_tools=True,
        )

    asked = []

    class Provider:
        async def chat_completion(self, request):
            asked.append(request.model)
            from types import SimpleNamespace

            return SimpleNamespace(choices=[{"message": {"content": "A title"}}])

    def service(*ids):
        class LLM:
            catalog = ModelCatalog(additional_models=[info(model_id) for model_id in ids])

            async def get(self, info):
                return Provider()

        return ChatReplyService(LLM(), None, Settings())

    # Duck Mini is offered: it makes the title, whatever model the chat uses
    asyncio.run(
        service("duckutils-sonnet", "duckutils-haiku").title("hello there", "duckutils-sonnet")
    )
    # it is not offered: the model of the request does
    asyncio.run(service("duckutils-sonnet").title("hello there", "duckutils-sonnet"))

    assert asked == ["name-duckutils-haiku", "name-duckutils-sonnet"]


def test_the_browser_rules_have_one_honest_rule_for_every_permission_mode():
    from src.agents.chat.prompts.system import BROWSER_RULES

    # no rule is tied to a mode (manual, auto or full): the same text holds for all of them
    for mode in ("manual", "auto", "full"):
        assert mode not in BROWSER_RULES.lower().replace("manually", "")
    assert "only when the user's request clearly asked for it" in BROWSER_RULES
    assert "Never put secrets" in BROWSER_RULES
