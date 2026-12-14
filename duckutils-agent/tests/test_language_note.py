"""The rule for the note on the user's language mistakes: in web chat, not in CLI coding mode."""

import asyncio
import uuid

from langchain_core.messages import AIMessageChunk

import test_chat
import test_chat_memory
import test_code_mode
from src.agents.chat.prompts.reviewer import REVIEWER_PROMPT

RULE = "<language_note>"


def test_the_tool_path_has_the_rule(monkeypatch):
    _, model = test_chat_memory.reply(monkeypatch, AIMessageChunk(content="ok"))
    assert RULE in test_chat_memory.system_of(model)


def test_the_plain_stream_has_the_rule(monkeypatch):
    provider = test_chat.FakeProvider()
    service = test_chat.make_service(monkeypatch, provider, test_chat.Recorder())
    payload = {"messages": test_chat.HISTORY, "model_id": None}

    asyncio.run(test_chat.read(service, uuid.uuid4(), payload))

    assert RULE in provider.requests[0].messages[0].content


def test_the_coding_mode_has_no_rule(monkeypatch):
    model = test_code_mode.Model(AIMessageChunk(content="Done."))
    service = test_code_mode.make_service(monkeypatch, model)

    asyncio.run(test_code_mode.drive(service, test_code_mode.answering(service)))

    assert RULE not in model.seen[0].content


def test_the_reviewer_keeps_the_note():
    assert "corrects the language of the user's message" in REVIEWER_PROMPT
