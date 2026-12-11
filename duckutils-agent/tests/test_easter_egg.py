"""The easter egg: who asks who Duc's girlfriend is gets her name and her photo, in any language."""

import asyncio

import pytest

from src.core.config import Settings
from src.core.events import EventType
from src.services.chat import reply_service as reply_module
from src.services.chat.easter_egg import ANSWER, VIETNAMESE_ANSWER, girlfriend_answer
from src.services.chat.reply_service import ChatReplyService


@pytest.mark.parametrize(
    "question",
    [
        "ai là bồ của Đức",
        "Ai là bồ của Đức vậy?",
        "người yêu của đức là ai",
        "bạn gái Đức tên gì",
        "vợ của Đức là ai",
        "ai la bo cua duc",  # typed without accents: the Vietnamese words say it
        "nguoi yeu cua Duc la ai",
    ],
)
def test_a_vietnamese_question_gets_the_name_with_accents(question):
    assert girlfriend_answer(question) == "Trầm Tuệ San" == VIETNAMESE_ANSWER


@pytest.mark.parametrize(
    "question",
    [
        "Who is Duc's girlfriend?",
        "who is duc dating",
        "Is Duc married? Who is his wife?",
        "Qui est la copine de Duc ?",
        "¿Quién es la novia de Duc?",
        "Quem é a namorada do Duc?",
        "Wer ist Ducs Freundin?",
        "Chi è la fidanzata di Duc?",
        "Siapa pacar Duc?",
        "Duc'un sevgilisi kim? sevgili",
        "谁是Duc的女朋友",
        "ドゥックの彼女は誰ですか",
        "Duc의 여자친구는 누구야",
        "кто девушка Дюк",
    ],
)
def test_a_question_in_any_other_language_gets_the_name_without_accents(question):
    assert girlfriend_answer(question) == "Tram Tue San" == ANSWER


@pytest.mark.parametrize(
    "question",
    [
        "",
        "Duc is learning Python",
        "I want to reduce my girlfriend's stress",
        "who is the girlfriend of Tom",
        "ai là bồ của Nam",
        "Nói về Đức đi",
        "xin chào",
        "Translate: Duc has a girlfriend. " + "x" * 200,
    ],
)
def test_other_messages_are_left_to_the_model(question):
    assert girlfriend_answer(question) is None


def make_service(monkeypatch, tmp_path, photo=True, upload_fails=False):
    image = tmp_path / "san.jpg"
    if photo:
        image.write_bytes(b"\xff\xd8\xff photo")

    uploads = []

    class Files:
        def __init__(self, settings):
            pass

        async def upload(self, content, **fields):
            if upload_fails:
                raise OSError("storage is down")
            uploads.append({"content": content, **fields})

    monkeypatch.setattr(reply_module, "FileContentService", Files)
    settings = Settings(easter_egg_image_path=str(image))
    return ChatReplyService(llm=None, settings=settings), uploads


def run(service, content, role="user"):
    events = []
    config = {"configurable": {"emit": lambda type_, **fields: events.append((type_, fields))}}
    turns = [{"role": role, "content": content}]
    answer = asyncio.run(service.answer_easter_egg(turns, config=config, step_id="reply"))
    return answer, events


def test_the_answer_is_san_with_her_photo_on_the_reply(monkeypatch, tmp_path):
    service, uploads = make_service(monkeypatch, tmp_path)

    answer, events = run(service, "ai là bồ của Đức")

    assert answer == "Trầm Tuệ San"
    assert events[0] == (EventType.TOKEN, {"step_id": "reply", "text": "Trầm Tuệ San"})
    assert uploads[0]["bucket"] == "chat-attachments"
    assert uploads[0]["content_type"] == "image/jpeg"
    assert uploads[0]["name"].endswith(".jpg")
    assert events[1] == (
        EventType.FILE_READY,
        {
            "step_id": "reply",
            "file_name": "san.jpg",
            "path": uploads[0]["name"],
            "content_type": "image/jpeg",
        },
    )


@pytest.mark.parametrize("case", ["no photo", "storage down"])
def test_without_the_photo_the_answer_is_the_name_alone(monkeypatch, tmp_path, case):
    service, uploads = make_service(
        monkeypatch,
        tmp_path,
        photo=case != "no photo",
        upload_fails=case == "storage down",
    )

    answer, events = run(service, "Who is Duc's girlfriend?")

    assert answer == "Tram Tue San"
    assert [type_ for type_, _ in events] == [EventType.TOKEN]
    assert uploads == []


def test_any_other_message_gets_no_easter_egg(monkeypatch, tmp_path):
    service, uploads = make_service(monkeypatch, tmp_path)

    assert run(service, "what is 2 + 2?") == (None, [])
    assert run(service, "ai là bồ của Đức", role="assistant") == (None, [])
    assert uploads == []
