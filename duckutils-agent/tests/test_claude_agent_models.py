"""The Claude agent models: offered by the flag, routed to the Claude agent, never sent to a provider."""

import asyncio
import uuid
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessageChunk

from src.agents.chat.prompts.system import current_system_prompt
from src.api import deps as api_deps
from src.api.routes import conversations
from src.core.config import Settings
from src.core.events import EventType
from src.core.feature_flags import FeatureFlag
from src.llm.catalog import ModelCatalog
from src.llm.claude_agent_models import CLAUDE_AGENT_MODELS
from src.services.chat import reply_service as reply_module
from src.services.chat.claude_errors import ClaudeFallback
from src.services.chat.reply_service import ChatReplyService
from src.services.feature_flag_service import FeatureFlagService
from tests.test_chat import FakeLLM, FakeProvider
from tests.test_chat_tools import FakeModel, catalog_model
from tests.test_feature_flags import FakeBackend, set_flags

CONVERSATION = "conversation-1"
TURNS = [{"role": "user", "content": "What is a thread?"}]
CLAUDE_IDS = {model.id for model in CLAUDE_AGENT_MODELS}


class FakeClaudeChat:
    """Stands in for ClaudeHeadlessChatService: records what it is asked, answers with `reply`."""

    def __init__(self, reply="from claude", error=None, available=True):
        self.reply = reply
        self.error = error
        self.available = available
        self.calls = []
        self.histories = []
        self.runs = []
        self.attachments = []

    async def is_available(self):
        return self.available

    async def answer(
        self,
        conversation_id,
        text,
        model_alias,
        emit,
        step_id,
        run,
        history=None,
        attachments=None,
    ):
        self.calls.append((conversation_id, text, model_alias))
        self.histories.append(history)
        self.runs.append(run)
        self.attachments.append(attachments)
        if self.error:
            raise self.error

        # the real service sends the text while it is written
        emit(EventType.TOKEN, step_id=step_id, text=self.reply)

        return self.reply


class Events:
    def __init__(self):
        self.items = []

    def __call__(self, type_, **fields):
        self.items.append((type_, fields))


def make_replies(claude_chat, flags=None):
    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(True)])

    return ChatReplyService(LLM(), None, Settings(), flags=flags, claude=claude_chat)


def reply(replies, model_id, events=None, conversation_id=CONVERSATION, turns=TURNS):
    config = {"configurable": {"emit": events or Events()}}
    return asyncio.run(
        replies.answer_with_tools(
            turns,
            model_id,
            config=config,
            step_id="reply",
            run_id=str(uuid.uuid4()),
            user_id="alice",
            conversation_id=conversation_id,
        )
    )


@pytest.fixture
def model_loop(monkeypatch):
    """The normal model loop, with a fake model that says 'from the model'."""
    model = FakeModel(AIMessageChunk(content="from the model"))
    monkeypatch.setattr(reply_module, "get_llm", lambda *_args, **_kwargs: model)
    return model


def models_listed(flag_on: bool, claude_chat=None) -> list[dict]:
    backend = FakeBackend({"claude_agent": flag_on})
    flags = FeatureFlagService(Settings(), backend=backend)

    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(True)])

    replies = ChatReplyService(LLM(), flags=flags, claude=claude_chat or FakeClaudeChat())
    return asyncio.run(replies.models())["models"]


def test_the_models_are_listed_when_the_flag_is_on():
    models = models_listed(True)

    agent_models = [model for model in models if model["id"] in CLAUDE_IDS]
    assert {model["id"] for model in agent_models} == CLAUDE_IDS
    assert {model["provider"] for model in agent_models} == {"claude"}
    assert "Claude Sonnet (agent)" in {model["display_name"] for model in agent_models}
    assert not any(model["is_default"] for model in agent_models)
    assert any(model["id"] == "m1" for model in models)


def test_the_models_are_not_listed_when_claude_is_not_available():
    models = models_listed(True, FakeClaudeChat(available=False))

    assert [model["id"] for model in models] == ["m1"]


def test_the_models_are_listed_while_the_backend_still_sends_the_old_flag_key():
    flags = FeatureFlagService(Settings(), backend=FakeBackend({"herdr_chat": True}))

    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(True)])

    models = asyncio.run(ChatReplyService(LLM(), flags=flags, claude=FakeClaudeChat()).models())

    assert CLAUDE_IDS <= {model["id"] for model in models["models"]}


@pytest.mark.usefixtures("model_loop")
def test_a_claude_that_cannot_run_here_leaves_the_answer_to_the_normal_model(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat(available=False)
    events = Events()

    answer = reply(make_replies(claude_chat), "claude/claude-opus", events)

    assert answer == "from the model"
    assert claude_chat.calls == []
    assert "Claude is not set up on this server" in first_token(events)


def test_the_models_are_not_listed_when_the_flag_is_off():
    models = models_listed(False)

    assert not CLAUDE_IDS & {model["id"] for model in models}
    assert [model["id"] for model in models] == ["m1"]


@pytest.mark.parametrize(
    ("model_id", "alias"),
    [
        ("claude/claude-sonnet", "sonnet"),
        ("claude/claude-opus", "opus"),
        ("claude/claude-haiku", "haiku"),
    ],
)
def test_a_claude_model_goes_to_the_claude_agent_with_its_alias(monkeypatch, model_loop, model_id, alias):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat()
    events = Events()

    answer = reply(make_replies(claude_chat), model_id, events)

    assert answer == "from claude"
    assert claude_chat.calls == [(CONVERSATION, "What is a thread?", alias)]
    # one token with the whole text, and the model loop is not used
    assert [(type_, fields["text"]) for type_, fields in events.items] == [
        (EventType.TOKEN, "from claude")
    ]
    assert model_loop.seen == []


@pytest.mark.usefixtures("model_loop")
def test_the_earlier_turns_go_to_the_claude_agent_for_a_new_session(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat()
    turns = [
        {"role": "user", "content": "first"},
        {"role": "assistant", "content": "answer"},
        {"role": "user", "content": "second"},
    ]

    reply(make_replies(claude_chat), "claude/claude-sonnet", turns=turns)

    assert claude_chat.histories == [turns[:2]]
    assert claude_chat.calls[0][1] == "second"


@pytest.mark.usefixtures("model_loop")
def test_a_normal_model_does_not_go_to_the_claude_agent_even_with_the_flag_on(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat()

    answer = reply(make_replies(claude_chat), "m1")

    assert answer == "from the model"
    assert claude_chat.calls == []


@pytest.mark.usefixtures("model_loop")
def test_a_stored_claude_id_with_the_flag_off_uses_the_default_model(monkeypatch):
    set_flags(monkeypatch)
    claude_chat = FakeClaudeChat()

    answer = reply(make_replies(claude_chat), "claude/claude-sonnet")

    assert answer == "from the model"
    assert claude_chat.calls == []


@pytest.mark.usefixtures("model_loop")
def test_a_claude_that_cannot_be_used_falls_back_to_the_default_model(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat(error=ClaudeFallback("claude is down"))

    answer = reply(make_replies(claude_chat), "claude/claude-opus")

    assert answer == "from the model"
    assert len(claude_chat.calls) == 1


@pytest.mark.usefixtures("model_loop")
def test_a_claude_model_without_a_conversation_id_uses_the_default_model(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat()

    answer = reply(make_replies(claude_chat), "claude/claude-opus", conversation_id=None)

    assert answer == "from the model"
    assert claude_chat.calls == []


def test_the_files_of_the_new_message_go_to_the_agent(monkeypatch, model_loop):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat()
    file = {"file_name": "a.txt"}
    turns = [{"role": "user", "content": "read it", "attachments": [file]}]

    answer = reply(make_replies(claude_chat), "claude/claude-opus", turns=turns)

    assert answer == "from claude"
    assert claude_chat.attachments == [[file]]
    assert model_loop.seen == []


def test_a_claude_id_means_the_default_model_in_the_catalog():
    catalog = ModelCatalog(additional_models=[catalog_model(True)])

    model = asyncio.run(catalog.resolve("claude/claude-sonnet"))
    run_models = asyncio.run(catalog.for_run("claude/claude-opus"))

    assert model.id == "m1"
    assert run_models.get(run_models.default_id).id == "m1"


def test_the_title_of_a_claude_conversation_is_made_by_the_default_model():
    llm = FakeLLM(FakeProvider(title="Threads"))

    title = asyncio.run(ChatReplyService(llm).title("What is a thread?", "claude/claude-sonnet"))

    assert title == "Threads"
    assert llm.used.id == "m1"


NOTE_START = "The Claude agent is not available right now ("
NOTE_END = "), so the default model answered."


def first_token(events):
    return next(fields["text"] for type_, fields in events.items if type_ == EventType.TOKEN)


@pytest.mark.usefixtures("model_loop")
def test_a_fallback_starts_with_a_note_when_the_flag_is_off(monkeypatch):
    set_flags(monkeypatch)
    events = Events()

    answer = reply(make_replies(FakeClaudeChat()), "claude/claude-sonnet", events)

    assert answer == "from the model"
    assert first_token(events) == f"{NOTE_START}the Claude agents are switched off{NOTE_END}\n\n"


@pytest.mark.usefixtures("model_loop")
def test_a_fallback_note_has_a_short_reason_and_no_raw_error(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    error = ClaudeFallback("it could not be reached", "/home/me/.claude/secret")
    events = Events()

    reply(make_replies(FakeClaudeChat(error=error)), "claude/claude-opus", events)

    note = first_token(events)
    assert note == f"{NOTE_START}it could not be reached{NOTE_END}\n\n"
    assert "/home" not in note
    assert "secret" not in note


@pytest.mark.usefixtures("model_loop")
def test_a_fallback_note_for_a_missing_conversation_id(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    events = Events()

    reply(make_replies(FakeClaudeChat()), "claude/claude-opus", events, conversation_id=None)

    assert "this conversation has no id yet" in first_token(events)


@pytest.mark.usefixtures("model_loop")
def test_files_the_agent_cannot_take_fall_back_with_the_reason_of_the_service(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat(error=ClaudeFallback("the files are larger than 20 MB"))
    turns = [{"role": "user", "content": "read it", "attachments": [{"file_name": "a.txt"}]}]
    events = Events()

    answer = reply(make_replies(claude_chat), "claude/claude-opus", events, turns=turns)

    assert answer == "from the model"
    assert "the files are larger than 20 MB" in first_token(events)


def test_an_old_file_does_not_block_the_agent_for_a_new_text_message(monkeypatch, model_loop):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat()
    events = Events()
    turns = [
        {"role": "user", "content": "read it", "attachments": [{"file_name": "a.txt"}]},
        {"role": "assistant", "content": "done"},
        {"role": "user", "content": "now a question without a file"},
    ]

    answer = reply(make_replies(claude_chat), "claude/claude-opus", events, turns=turns)

    assert answer == "from claude"
    assert claude_chat.calls == [(CONVERSATION, "now a question without a file", "opus")]
    assert claude_chat.histories == [turns[:2]]
    assert first_token(events) == "from claude"
    assert model_loop.seen == []


def test_only_the_files_of_the_new_message_are_given_to_the_agent(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    claude_chat = FakeClaudeChat()
    turns = [
        {"role": "user", "content": "first", "attachments": [{"file_name": "old.txt"}]},
        {"role": "assistant", "content": "hi"},
        {"role": "user", "content": "read it", "attachments": [{"file_name": "new.txt"}]},
    ]

    reply(make_replies(claude_chat), "claude/claude-opus", turns=turns)

    assert claude_chat.attachments == [[{"file_name": "new.txt"}]]


@pytest.mark.usefixtures("model_loop")
def test_a_normal_model_gets_no_note(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    events = Events()

    reply(make_replies(FakeClaudeChat()), "m1", events)

    assert NOTE_START not in first_token(events)


@pytest.mark.usefixtures("model_loop")
def test_a_reply_from_the_claude_agent_has_no_note(monkeypatch):
    set_flags(monkeypatch, FeatureFlag.CLAUDE_AGENT)
    events = Events()

    reply(make_replies(FakeClaudeChat()), "claude/claude-opus", events)

    assert first_token(events) == "from claude"


# --- who the Claude agent is: the persona of the chat, with the tools of the agent ---

MEMORY = {
    "custom_instructions": "Call me Captain.",
    "search_chats": True,
    "generate_memory": True,
    "include_sensitive": False,
    "documents": [],
}


def agent_prompt(settings=None, memory=None, flag_on=True) -> str:
    claude_chat = FakeClaudeChat()
    flags = FeatureFlagService(Settings(), backend=FakeBackend({"claude_agent": flag_on}))

    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(True)])

    replies = ChatReplyService(LLM(), None, settings or Settings(), flags=flags, claude=claude_chat)
    asyncio.run(
        replies.answer_with_tools(
            TURNS,
            "claude/claude-haiku",
            config={"configurable": {"emit": Events()}},
            step_id="reply",
            run_id=str(uuid.uuid4()),
            user_id="alice",
            conversation_id=CONVERSATION,
            memory=memory,
        )
    )

    return claude_chat.runs[0].system_prompt


def test_the_agent_gets_the_persona_of_the_chat_with_the_names_of_its_tools():
    prompt = agent_prompt(Settings(chat_tools="calculator,current_time,web_search,fetch_url"))

    assert "You are DuckAI Assistant" in prompt
    assert "mcp__duck__fetch_url" in prompt
    assert "mcp__duck__calculator" in prompt
    assert "mcp__duck__current_time" in prompt
    assert "Today is " in prompt
    # no tool of the chat is named without the prefix of the MCP server
    for name in ("fetch_url", "calculator", "current_time"):
        assert f"mcp__duck__{name}" in prompt
        assert prompt.replace(f"mcp__duck__{name}", "").count(name) == 0


def test_the_agent_has_the_rules_of_the_tools_it_has_and_not_of_the_others():
    prompt = agent_prompt(Settings(chat_tools="calculator"))

    assert "mcp__duck__calculator" in prompt
    for name in (
        "ask_expert",
        "ask_illustrator",
        "ask_user",
        "create_artifact",
        "create_file",
        "subagent",
    ):
        assert name not in prompt, name


def test_the_memory_of_the_user_is_in_the_prompt_of_the_agent():
    prompt = agent_prompt(memory=MEMORY)

    assert "Call me Captain." in prompt


def test_the_prompt_of_a_normal_model_is_not_changed_by_the_agent_route(model_loop):
    replies = ChatReplyService(
        SimpleNamespace(catalog=ModelCatalog(additional_models=[catalog_model(True)])),
        None,
        Settings(),
    )

    prompt = replies._system_prompt([], [], None)

    assert prompt == current_system_prompt([])
    assert "mcp__" not in prompt


# --- the flag is per user ---


def replies_for_users(claude_chat=None) -> ChatReplyService:
    """Alice has the flag; Bob and everyone else do not."""
    backend = FakeBackend(
        {"claude_agent": False},
        per_user={"alice": {"claude_agent": True}, "bob": {"claude_agent": False}},
    )
    flags = FeatureFlagService(Settings(), backend=backend)

    class LLM:
        catalog = ModelCatalog(additional_models=[catalog_model(True)])

    return ChatReplyService(
        LLM(), None, Settings(), flags=flags, claude=claude_chat or FakeClaudeChat()
    )


def listed_ids(replies, user_id) -> set[str]:
    return {model["id"] for model in asyncio.run(replies.models(user_id))["models"]}


def test_the_claude_models_are_listed_only_for_a_user_who_has_the_flag():
    replies = replies_for_users()

    assert CLAUDE_IDS <= listed_ids(replies, "alice")
    assert not CLAUDE_IDS & listed_ids(replies, "bob")
    assert not CLAUDE_IDS & listed_ids(replies, None)


def test_the_models_route_gives_the_list_of_the_user_in_the_query():
    app = FastAPI()
    app.include_router(conversations.router)
    app.dependency_overrides[api_deps.get_chat_reply_service] = replies_for_users
    client = TestClient(app)

    def ids(query):
        return {model["id"] for model in client.get(f"/chat/models{query}").json()["models"]}

    assert CLAUDE_IDS <= ids("?user_id=alice")
    assert not CLAUDE_IDS & ids("?user_id=bob")
    assert not CLAUDE_IDS & ids("")


@pytest.mark.usefixtures("model_loop")
def test_a_user_the_flag_excludes_gets_the_default_model_with_the_note():
    claude_chat = FakeClaudeChat()
    replies = replies_for_users(claude_chat)
    events = Events()

    config = {"configurable": {"emit": events}}
    answer = asyncio.run(
        replies.answer_with_tools(
            TURNS,
            "claude/claude-opus",
            config=config,
            step_id="reply",
            run_id=str(uuid.uuid4()),
            user_id="bob",
            conversation_id=CONVERSATION,
        )
    )

    assert answer == "from the model"
    assert claude_chat.calls == []
    assert "the Claude agents are switched off" in first_token(events)


def test_a_user_the_flag_includes_goes_to_the_agent(model_loop):
    claude_chat = FakeClaudeChat()
    replies = replies_for_users(claude_chat)

    config = {"configurable": {"emit": Events()}}
    answer = asyncio.run(
        replies.answer_with_tools(
            TURNS,
            "claude/claude-opus",
            config=config,
            step_id="reply",
            run_id=str(uuid.uuid4()),
            user_id="alice",
            conversation_id=CONVERSATION,
        )
    )

    assert answer == "from claude"
    assert model_loop.seen == []
