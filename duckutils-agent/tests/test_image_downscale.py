"""Pictures sent to the model are made smaller, and sent only where the model needs them."""

import asyncio
import base64
import io
import os

import pytest
from langchain_core.messages import AIMessageChunk, HumanMessage
from langchain_core.tools import tool
from PIL import Image, ImageDraw

from src.agents.common.tool_loop import run_tool_loop
from src.llm.types import ImagePart, TextPart
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.image_downscale import MAX_BYTES, MAX_SIDE, shrink_image
from src.tools.registry import get_tools, register
from tests.test_chat_attachments import FakeFiles, attachment, turn
from tests.test_tool_loop import Model, call


def encode(picture, format_="PNG", **options):
    buffer = io.BytesIO()
    picture.save(buffer, format_, **options)
    return buffer.getvalue()


def screenshot(width=3000, height=2000):
    """White page with lines of text: few colours, like a screenshot of a document."""
    picture = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(picture)
    for row in range(0, height, 40):
        draw.text(
            (20, row), "Question 12: the bond pays 5% a year, what is its price?", fill="black"
        )
    return encode(picture)


def photo(width=3000, height=2000):
    """Random pixels: the most colours a picture can have, and the hardest to make small."""
    return encode(Image.frombytes("RGB", (width, height), os.urandom(width * height * 3)))


def size_of(data):
    return Image.open(io.BytesIO(data)).size


# --- the downscale ---


def test_a_big_screenshot_is_cut_to_the_limits_and_stays_a_png():
    original = screenshot()

    small, media_type = shrink_image(original, "image/png")

    assert media_type == "image/png"  # the text stays sharp
    assert max(size_of(small)) == MAX_SIDE
    assert len(small) <= MAX_BYTES
    assert size_of(small)[0] / size_of(small)[1] == pytest.approx(1.5, abs=0.01)  # same shape


def test_a_big_photo_becomes_a_jpeg_under_the_size_limit():
    small, media_type = shrink_image(photo(), "image/png")

    assert media_type == "image/jpeg"
    assert max(size_of(small)) <= MAX_SIDE
    assert len(small) <= MAX_BYTES


def test_a_tiny_picture_is_sent_untouched():
    original = encode(Image.new("RGB", (40, 30), "red"))

    small, media_type = shrink_image(original, "image/png")

    assert small is original and media_type == "image/png"


def test_a_picture_is_never_made_larger():
    # small on the sides but heavy in bytes: it may lose bytes, never pixels
    original = photo(900, 700)

    small, _ = shrink_image(original, "image/png")

    assert size_of(small)[0] <= 900 and size_of(small)[1] <= 700
    assert len(small) <= MAX_BYTES


def test_a_picture_with_transparency_becomes_a_jpeg_on_white():
    noise = Image.frombytes("RGBA", (2000, 1500), os.urandom(2000 * 1500 * 4))

    small, media_type = shrink_image(encode(noise), "image/png")

    assert media_type == "image/jpeg"
    assert Image.open(io.BytesIO(small)).mode == "RGB"


def test_a_file_that_is_not_an_image_is_refused():
    with pytest.raises(ValueError):
        shrink_image(b"this is not a picture", "image/png")


# --- the pictures the user attaches ---


def read(files, turns):
    reader = ChatAttachmentReader(FakeFiles(files))
    return asyncio.run(reader.messages(turns, "system")), reader.files


def test_the_reader_sends_the_smaller_copy_and_keeps_the_original_in_storage():
    original = screenshot()
    files = {"exam.png": original}

    messages, store = read(files, [turn("SOLVE", attachment("exam.png", "image", "image/png"))])

    sent = next(part for part in messages[1].content if isinstance(part, ImagePart))
    assert len(base64.b64decode(sent.data)) < len(original)
    assert max(size_of(base64.b64decode(sent.data))) == MAX_SIDE
    assert store.files["exam.png"] is original  # untouched


def test_a_file_that_is_not_an_image_gets_the_could_not_be_read_note():
    messages, _ = read(
        {"fake.png": b"not a picture"},
        [turn("what is this?", attachment("fake.png", "image", "image/png"))],
    )

    assert "could not be read" in messages[1].content[0].text
    assert not any(isinstance(part, ImagePart) for part in messages[1].content)


def test_an_old_picture_becomes_a_note_and_is_not_even_read():
    files = {"exam.png": screenshot(800, 600)}
    turns = [
        turn("SOLVE", attachment("exam.png", "image", "image/png")),
        {"role": "assistant", "content": "The price is 95.2."},
        turn("and with a rate of 6%?"),
    ]

    messages, store = read(files, turns)

    old = messages[1].content
    assert isinstance(old[0], TextPart) and 'Attached image "exam.png"' in old[0].text
    assert "already seen earlier" in old[0].text
    assert not any(isinstance(part, ImagePart) for part in old)
    assert old[-1] == TextPart(text="SOLVE")  # the question stays
    assert messages[2].content == "The price is 95.2."  # so does the answer
    assert store.reads == []  # the bytes were not even fetched


def test_a_retry_or_edit_of_the_turn_with_the_picture_keeps_it():
    files = {"exam.png": screenshot(800, 600)}
    # the turn being answered is the last one: the same list, after an edit or a retry
    turns = [
        turn("hello"),
        {"role": "assistant", "content": "Hi."},
        turn("SOLVE it", attachment("exam.png", "image", "image/png")),
    ]

    messages, _ = read(files, turns)

    assert any(isinstance(part, ImagePart) for part in messages[3].content)


def test_only_the_newest_turn_sends_its_picture():
    files = {"a.png": screenshot(800, 600), "b.png": screenshot(800, 600)}
    turns = [
        turn("first", attachment("a.png", "image", "image/png")),
        {"role": "assistant", "content": "ok"},
        turn("second", attachment("b.png", "image", "image/png")),
    ]

    messages, store = read(files, turns)

    assert not any(isinstance(part, ImagePart) for part in messages[1].content)
    assert any(isinstance(part, ImagePart) for part in messages[3].content)
    assert [path for _, path in store.reads] == ["b.png"]


# --- the pictures a tool makes ---


def picture_b64(data):
    return base64.b64encode(data).decode("ascii")


@register
@tool
def show_big_picture(topic: str) -> dict:
    """Show the model a big picture."""
    return {
        "status": "completed",
        "model_images": [{"media_type": "image/png", "data": picture_b64(screenshot(2400, 1600))}],
    }


@register
@tool
def show_not_a_picture(topic: str) -> dict:
    """Show the model something that is not a picture."""
    return {
        "status": "completed",
        "model_images": [{"media_type": "image/png", "data": picture_b64(b"nope")}],
    }


def run(model, tool_name, *, sees_images=True):
    asyncio.run(
        run_tool_loop(
            model,
            [HumanMessage("look")],
            get_tools([tool_name]),
            config={"configurable": {}},
            step_id="s",
            sees_images=sees_images,
        )
    )


def images_of(messages):
    return [
        block
        for message in messages
        if isinstance(message.content, list)
        for block in message.content
        if isinstance(block, dict) and block.get("type") == "image"
    ]


def test_a_picture_from_a_tool_is_made_smaller_before_it_is_sent():
    model = Model(call("show_big_picture", topic="x"), AIMessageChunk(content="done"))

    run(model, "show_big_picture")

    (image,) = images_of(model.seen)
    sent = base64.b64decode(image["source"]["data"])
    assert max(size_of(sent)) == MAX_SIDE and len(sent) <= MAX_BYTES


def test_only_the_newest_picture_of_a_run_stays_in_the_conversation():
    model = Model(
        call("show_big_picture", topic="1"),
        call("show_big_picture", topic="2"),
        call("show_big_picture", topic="3"),
        AIMessageChunk(content="done"),
    )

    run(model, "show_big_picture")

    # the last call sees the newest picture only; the two before are notes
    assert len(images_of(model.seen)) == 1
    notes = [m.content for m in model.seen if isinstance(m.content, str) and "removed" in m.content]
    assert len(notes) == 2


def test_a_picture_that_is_not_a_picture_is_left_out():
    model = Model(call("show_not_a_picture", topic="x"), AIMessageChunk(content="done"))

    run(model, "show_not_a_picture")

    assert images_of(model.seen) == []


# --- the files of earlier turns ---


def test_a_file_of_an_earlier_turn_is_a_preview_when_the_model_can_read_more():
    text = "line of the report\n" * 700  # about 13,000 characters: under the threshold of 15,000
    files = {"report.txt": text.encode()}
    turns = [
        turn("summarise", attachment("report.txt", "file", "text/plain")),
        {"role": "assistant", "content": "It says a lot."},
        turn("and the second half?"),
    ]
    reader = ChatAttachmentReader(FakeFiles(files))

    messages = asyncio.run(reader.messages(turns, "system", can_read_more=True))
    newest_first = asyncio.run(
        reader.messages(
            [turn("summarise", attachment("report.txt", "file", "text/plain"))],
            "system",
            can_read_more=True,
        )
    )

    old = messages[1].content[0].text
    assert "[Preview: the first" in old and "read_attachment" in old
    assert len(old) < len(text) / 2
    # the same file in the newest turn is read in full
    assert "[Preview" not in newest_first[1].content[0].text
