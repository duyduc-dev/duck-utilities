"""The reviewer: when it runs, what it may change, and that it never fails a reply."""

import asyncio
import json

from langchain_core.messages import AIMessageChunk

from src.services.chat import review_service as review_module
from src.services.chat.review_service import ChatReviewService, apply_edits
from src.core.config import Settings
from tests.test_chat_tools import FakeModel, make_service, names, read

LONG = "Tổng cộng là \\(2 + 2 = 5\\) quả táo. " + "Giải thích thêm về phép cộng. " * 20
FIXED = LONG.replace("2 + 2 = 5", "2 + 2 = 4")
EDIT = "NOTE: đã sửa phép cộng\n<edit>\n<old>2 + 2 = 5</old>\n<new>2 + 2 = 4</new>\n</edit>"


class Reviewer:
    def __init__(self, reply):
        self.reply, self.seen = reply, []

    async def ainvoke(self, messages):
        self.seen.append(messages)
        if isinstance(self.reply, Exception):
            raise self.reply
        if self.reply is None:
            await asyncio.sleep(5)
        return AIMessageChunk(content=self.reply)


def run(monkeypatch, draft, review, *, model=None, **settings):
    reviewer = Reviewer(review)
    monkeypatch.setattr(review_module, "get_llm", lambda settings, model=None: reviewer)
    settings = Settings(**{"chat_tools": "calculator", **settings})
    service = make_service(
        monkeypatch, model or FakeModel(AIMessageChunk(content=draft)), settings=settings
    )
    payload = {"messages": [{"role": "user", "content": "Hai cộng hai?"}], "model_id": "m1"}
    chunks = asyncio.run(read(service, payload))
    events = [
        (chunk.split("\n")[0].removeprefix("event: "), json.loads(chunk.split("data: ")[1]))
        for chunk in chunks
    ]
    return events, reviewer


def test_a_wrong_draft_is_corrected_and_the_whole_text_is_sent_again(monkeypatch):
    events, reviewer = run(monkeypatch, LONG, EDIT)

    assert [name for name, _ in events] == [
        "message_started",
        "delta",
        "tool_call",
        "revised",
        "tool_result",
        "completed",
    ]
    assert events[1][1] == {"text": LONG}
    assert events[2][1] == {"tool": "review_answer", "args": {}}
    assert events[3][1] == {"text": FIXED}
    assert events[4][1] == {"tool": "review_answer", "ok": True, "result": "đã sửa phép cộng"}
    system, request = reviewer.seen[0]
    assert "Hai cộng hai?" in request.content and LONG in request.content
    assert "reviewer" in system.content


def test_a_good_draft_is_left_alone(monkeypatch):
    events, _ = run(monkeypatch, LONG, "NOTE: không cần chỉnh sửa")
    assert "revised" not in dict(events)
    assert dict(events)["tool_result"] == {
        "tool": "review_answer",
        "ok": True,
        "result": "không cần chỉnh sửa",
    }


def test_a_review_that_fails_is_too_slow_or_is_junk_keeps_the_draft(monkeypatch):
    for review, extra in (
        (ValueError("boom"), {}),
        (None, {"chat_review_timeout_seconds": 1}),
        ("Looks fine!", {}),
    ):
        events, _ = run(monkeypatch, LONG, review, **extra)
        assert [name for name, _ in events][-2:] == ["tool_result", "completed"]
        assert "revised" not in dict(events) and dict(events)["tool_result"]["ok"] is False


def test_short_answers_questions_and_a_switched_off_reviewer_are_not_reviewed(monkeypatch):
    question = AIMessageChunk(
        content=LONG,
        tool_calls=[
            {"name": "ask_user", "args": {"question": "Which?", "options": ["a", "b"]}, "id": "1"}
        ],
    )
    for draft, extra in (
        ("Chào bạn!", {}),
        (LONG, {"chat_review_enabled": False}),
        ("", {"model": FakeModel(question), "chat_tools": "ask_user"}),
    ):
        events, reviewer = run(monkeypatch, draft, EDIT, **extra)
        assert reviewer.seen == [] and "revised" not in dict(events)


def test_the_draft_is_all_the_client_was_sent_and_tool_results_go_to_the_reviewer(monkeypatch):
    model = FakeModel(
        AIMessageChunk(
            content="Để mình tính. ",
            tool_calls=[{"name": "calculator", "args": {"expression": "2+2"}, "id": "1"}],
        ),
        AIMessageChunk(content=LONG),
    )
    events, reviewer = run(monkeypatch, "", EDIT, model=model)

    assert dict(events)["revised"] == {"text": "Để mình tính. " + FIXED}
    assert "calculator: 4" in reviewer.seen[0][1].content


def test_only_edits_that_match_once_and_keep_the_code_blocks_are_applied():
    draft = "one two two\n```html-widget\n<b>x</b>\n```"
    edits = [
        ("two", "2"),  # twice
        ("three", "3"),  # not there
        ("", "0"),
        ("```html-widget\n", ""),  # would break the block
        ("one", "1"),
        ("<b>x</b>", "<b>y</b>"),  # a wrong widget can be corrected
    ]
    assert apply_edits(draft, edits) == "1 two two\n```html-widget\n<b>y</b>\n```"


PLAIN = (
    "Táo là một loại trái cây phổ biến, ăn ngon và bổ. " * 12
)  # 600 characters: no maths, no code


def test_a_plain_answer_without_tools_maths_or_code_is_not_reviewed(monkeypatch):
    events, reviewer = run(monkeypatch, PLAIN, EDIT)

    assert reviewer.seen == [] and "tool_call" not in dict(events)


def test_code_a_long_answer_or_tool_results_are_reviewed(monkeypatch):
    long_plain = "Táo là một loại trái cây phổ biến. " * 50  # about 1,750 characters
    code = PLAIN + "\n```python\nprint(1)\n```"

    for draft in (code, long_plain, PLAIN + " $$ x = 1 $$"):
        _, reviewer = run(monkeypatch, draft, "NOTE: không cần chỉnh sửa")
        assert len(reviewer.seen) == 1, draft[-30:]


def test_the_reviewer_gets_the_last_question_two_earlier_turns_and_short_tool_results():
    turns = [
        {"role": "user" if n % 2 == 0 else "assistant", "content": f"turn {n}"} for n in range(7)
    ]
    turns.append({"role": "user", "content": "last question"})
    results = [("fetch_url", "x" * 5000), ("calculator", "4")]

    request = ChatReviewService._request(turns, "draft", results)

    earlier = request.split("<conversation>")[1].split("</conversation>")[0]
    assert earlier.count("turn ") == 2 and "turn 5" in earlier and "turn 6" in earlier
    assert "last question" in request
    assert "x" * 1500 in request and "x" * 1501 not in request
    assert "calculator: 4" in request
