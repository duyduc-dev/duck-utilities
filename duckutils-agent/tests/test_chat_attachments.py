"""Attached files of the chat: schema, reading, limits, and the provider's wire format."""

import asyncio
import base64
import io

import pymupdf
import pytest
from PIL import Image
from pydantic import ValidationError

from src.agents.chat.models import ChatPayload
from src.llm.providers.free_claude_code import FreeClaudeCodeProvider
from src.llm.types import ChatCompletionRequest, ChatMessage, ImagePart, ModelConfig, ModelProvider, TextPart
from src.services.chat import attachment_reader as reader_module
from src.services.chat.attachment_reader import ChatAttachmentReader



def _tiny_png():
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), "white").save(buffer, "PNG")
    return buffer.getvalue()


PNG = _tiny_png()  # small and valid: the reader sends it as it is


class FakeFiles:
    def __init__(self, files):
        self.files, self.reads = files, []

    async def read_bytes(self, path, *, bucket=None):
        self.reads.append((bucket, path))
        if path not in self.files:
            raise FileNotFoundError(path)
        return self.files[path]


def attachment(name, kind="file", content_type="", path=None):
    return {
        "id": "a1",
        "file_name": name,
        "content_type": content_type,
        "kind": kind,
        "bucket": "chat-files",
        "path": path or name,
    }


def turn(content="question", *attachments):
    return {"role": "user", "content": content, "attachments": list(attachments)}


def build(files, turns):
    reader = ChatAttachmentReader(FakeFiles(files))
    return asyncio.run(reader.messages(turns, "system"))


def pdf_bytes(text):
    document = pymupdf.open()
    document.new_page().insert_text((72, 72), text)
    return document.tobytes()


# schema


def test_a_turn_takes_up_to_ten_attachments():
    def payload(count):
        item = {"id": "1", "file_name": "a.txt", "kind": "file", "bucket": "b", "path": "p"}
        return {"messages": [{"role": "user", "content": "hi", "attachments": [item] * count}]}

    assert len(ChatPayload(**payload(10)).messages[0].attachments) == 10
    with pytest.raises(ValidationError):
        ChatPayload(**payload(11))


def test_the_attachments_key_is_optional_and_strict():
    assert ChatPayload(messages=[{"role": "user", "content": "hi"}]).messages[0].attachments == []
    bad_kind = {"id": "1", "file_name": "a", "kind": "video", "bucket": "b", "path": "p"}
    with pytest.raises(ValidationError):
        ChatPayload(messages=[{"role": "user", "content": "hi", "attachments": [bad_kind]}])
    extra = {"id": "1", "file_name": "a", "kind": "file", "bucket": "b", "path": "p", "size": 3}
    with pytest.raises(ValidationError):
        ChatPayload(messages=[{"role": "user", "content": "hi", "attachments": [extra]}])


# parts building


def test_a_message_without_attachments_stays_a_string():
    messages = build({}, [{"role": "user", "content": "hello"}, turn("again")])
    assert [m.content for m in messages] == ["system", "hello", "again"]


def test_an_image_becomes_an_image_part_before_the_question():
    messages = build({"cat.png": PNG}, [turn("what is this?", attachment("cat.png", "image", "image/png"))])
    parts = messages[1].content
    assert isinstance(parts[1], ImagePart)
    assert parts[1].media_type == "image/png"
    assert base64.b64decode(parts[1].data) == PNG
    assert parts[-1] == TextPart(text="what is this?")


def test_the_image_type_falls_back_to_the_file_extension():
    messages = build({"a.jpg": PNG}, [turn("?", attachment("a.jpg", "image", "application/octet-stream"))])
    assert messages[1].content[1].media_type == "image/jpeg"


def test_files_are_labelled_with_their_names_and_read_from_their_bucket():
    files = FakeFiles({"notes.md": b"# Title", "data.csv": "a,b\n1,é".encode(), "doc.pdf": pdf_bytes("Hello PDF")})
    turns = [turn("sum up", attachment("notes.md"), attachment("data.csv"), attachment("doc.pdf", content_type="application/pdf"))]
    parts = asyncio.run(ChatAttachmentReader(files).messages(turns, "s"))[1].content
    texts = [p.text for p in parts]
    assert texts[0] == '[Attached file: "notes.md"]\n# Title\n[End of file: "notes.md"]'
    assert "a,b\n1,é" in texts[1]
    assert "Hello PDF" in texts[2] and 'doc.pdf' in texts[2]
    assert texts[3] == "sum up"
    assert files.reads[0] == ("chat-files", "notes.md")


def test_earlier_turns_keep_their_attachments():
    turns = [turn("first", attachment("a.txt")), {"role": "assistant", "content": "ok"}, turn("second")]
    messages = build({"a.txt": b"old file"}, turns)
    assert "old file" in messages[1].content[0].text
    assert messages[2].content == "ok" and messages[3].content == "second"


# a file that cannot be read


@pytest.mark.parametrize(
    "name, files, reason",
    [
        ("gone.txt", {}, "could not be read"),
        ("broken.pdf", {"broken.pdf": b"not a pdf"}, "could not be read"),
        ("a.zip", {"a.zip": b"PK"}, "cannot be read"),
        ("empty.txt", {"empty.txt": b"  \n"}, "no text"),
        ("a.bmp", {"a.bmp": b"BM"}, "not supported"),
    ],
)
def test_an_unreadable_file_becomes_a_note(name, files, reason):
    kind = "image" if name.endswith(".bmp") else "file"
    messages = build(files, [turn("q", attachment(name, kind))])
    parts = messages[1].content
    assert f'"{name}" was not read' in parts[0].text and reason in parts[0].text
    assert parts[-1].text == "q"  # the question still goes through


def test_one_bad_file_does_not_hide_the_others():
    messages = build({"ok.txt": b"fine"}, [turn("q", attachment("gone.txt"), attachment("ok.txt"))])
    assert "was not read" in messages[1].content[0].text
    assert "fine" in messages[1].content[1].text


def test_a_big_image_is_refused_with_a_note(monkeypatch):
    monkeypatch.setattr(reader_module, "MAX_IMAGE_BYTES", 4)
    messages = build({"big.png": PNG}, [turn("q", attachment("big.png", "image", "image/png"))])
    assert "larger than" in messages[1].content[0].text


# limits


def test_a_long_file_is_cut_and_says_so(monkeypatch):
    monkeypatch.setattr(reader_module, "MAX_FILE_CHARACTERS", 10)
    messages = build({"a.txt": b"x" * 25}, [turn("q", attachment("a.txt"))])
    text = messages[1].content[0].text
    assert "x" * 10 in text and "x" * 11 not in text
    assert "Cut: 15 more characters" in text


def test_the_total_is_shared_and_the_newest_turn_is_read_first(monkeypatch):
    monkeypatch.setattr(reader_module, "MAX_FILE_CHARACTERS", 10)
    monkeypatch.setattr(reader_module, "MAX_TOTAL_CHARACTERS", 15)
    files = {"old.txt": b"o" * 10, "new.txt": b"n" * 10, "last.txt": b"l" * 10}
    turns = [turn("1", attachment("old.txt")), turn("2", attachment("new.txt"), attachment("last.txt"))]
    messages = build(files, turns)
    newest = messages[2].content
    assert "n" * 10 in newest[0].text
    assert "l" * 5 in newest[1].text and "Cut" in newest[1].text  # 5 characters of budget left
    assert "text limit" in messages[1].content[0].text  # nothing left for the oldest


# provider wire format


def provider():
    return FreeClaudeCodeProvider(ModelConfig(provider=ModelProvider.FREE_CLAUDE_CODE, model="m"))


def request():
    image = ImagePart(media_type="image/png", data="QUJD")
    return ChatCompletionRequest(
        model="m",
        messages=[
            ChatMessage(role="system", content="be nice"),
            ChatMessage(role="user", content=[TextPart(text="look"), image]),
            ChatMessage(role="assistant", content="plain"),
        ],
    )


def test_images_go_out_as_anthropic_blocks_on_the_messages_endpoint():
    payload = provider()._payload(request(), stream=True, separate_system=True)
    assert payload["system"] == "be nice"
    assert payload["messages"][0]["content"] == [
        {"type": "text", "text": "look"},
        {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "QUJD"}},
    ]
    assert payload["messages"][1]["content"] == "plain"


def test_images_go_out_as_data_urls_on_the_chat_endpoint():
    payload = provider()._payload(request(), stream=False)
    assert payload["messages"][1]["content"][1] == {
        "type": "image_url",
        "image_url": {"url": "data:image/png;base64,QUJD"},
    }
    assert payload["messages"][0]["content"] == "be nice"


# a message of only files


def test_a_message_of_only_files_gets_a_neutral_line_and_the_model_gets_the_files():
    item = attachment("notes.txt", content_type="text/plain")
    payload = ChatPayload(messages=[{"role": "user", "content": "", "attachments": [item]}])

    turns = [payload.messages[0].model_dump()]
    messages = build({"notes.txt": b"hello"}, turns)

    assert payload.messages[0].content == "The user sent only the attached files."
    parts = messages[1].content
    assert any("hello" in getattr(part, "text", "") for part in parts)
    assert parts[-1].text == "The user sent only the attached files."


def test_a_whitespace_only_message_with_a_file_is_also_files_only():
    payload = ChatPayload(messages=[{"role": "user", "content": "  \n", "attachments": [attachment("a.txt")]}])

    assert payload.messages[0].content == "The user sent only the attached files."


@pytest.mark.parametrize("content", ["", "   "])
def test_a_message_with_no_text_and_no_file_is_still_refused(content):
    with pytest.raises(ValidationError):
        ChatPayload(messages=[{"role": "user", "content": content}])
    with pytest.raises(ValidationError):
        ChatPayload(messages=[{"role": "user", "content": content, "attachments": []}])


def test_an_assistant_turn_still_needs_text():
    with pytest.raises(ValidationError):
        ChatPayload(
            messages=[
                {"role": "assistant", "content": ""},
                {"role": "user", "content": "hi"},
            ]
        )


def test_a_title_for_a_first_message_of_only_files_uses_the_file_names():
    from src.api.schemas import ChatTitleRequest

    assert ChatTitleRequest(first_message="", attachment_names=["plan.pdf"]).attachment_names == ["plan.pdf"]
    assert ChatTitleRequest(first_message="hi").first_message == "hi"
    with pytest.raises(ValidationError):
        ChatTitleRequest(first_message="")
    with pytest.raises(ValidationError):
        ChatTitleRequest(first_message="  ", attachment_names=[])
