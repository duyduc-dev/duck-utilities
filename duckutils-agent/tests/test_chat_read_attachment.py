"""read_attachment: pages, search and OCR of the files of a conversation, and the preview of long files."""

import asyncio

import pymupdf
import pytest

from src.core.config import Settings
from src.services.chat import document as document_module
from src.services.chat.attachment_reader import (
    PREVIEW_CHARACTERS,
    PREVIEW_THRESHOLD_CHARACTERS,
    ChatAttachmentReader,
)
from src.services.file_content_service import FileContentService
from src.tools.file.chat_read_attachment import ChatReadAttachmentTool

SETTINGS = Settings()


def pdf_of(pages: list[str]) -> bytes:
    with pymupdf.open() as document:
        for text in pages:
            page = document.new_page()
            if text:
                page.insert_text((72, 72), text)
        return document.tobytes()


def scanned_pdf() -> bytes:
    with pymupdf.open() as document:
        page = document.new_page()
        picture = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 40, 40), False)
        picture.clear_with(200)
        page.insert_image(page.rect, pixmap=picture)
        return document.tobytes()


class Files(FileContentService):
    def __init__(self, files: dict[str, bytes]):
        super().__init__(SETTINGS)
        self.stored = files

    async def read_bytes(self, file_path, *, bucket=None):
        return self.stored[file_path]


def attachment(name, content_type):
    return {
        "file_name": name,
        "content_type": content_type,
        "kind": "file",
        "bucket": "chat-attachments",
        "path": name,
    }


def read_tool(name, data, content_type="application/pdf", ocr_languages=""):
    return ChatReadAttachmentTool(
        files=Files({name: data}),
        ocr_languages=ocr_languages,
        attachments={name: attachment(name, content_type)},
    )


def call(tool, **arguments):
    return asyncio.run(tool.ainvoke(arguments))


BOOK = pdf_of([f"Chapter {number} talks about subject{number}." for number in range(1, 13)])


def test_read_attachment_reads_the_pages_asked_for_and_says_what_is_left():
    result = call(read_tool("book.pdf", BOOK), file_name="book.pdf", pages="3-4")

    assert result.startswith("'book.pdf', pages 3-4 of 12. Ask for pages 5-12 to continue.")
    assert "[page 3]\nChapter 3 talks about subject3." in result
    assert "Chapter 5" not in result


def test_read_attachment_reads_no_more_than_ten_pages_at_a_time():
    result = call(read_tool("book.pdf", BOOK), file_name="book.pdf", pages="1-12")

    assert "pages 1-10 of 12" in result
    assert "Chapter 11" not in result


def test_read_attachment_without_pages_reads_the_first_ones():
    result = call(read_tool("book.pdf", BOOK), file_name="book.pdf")

    assert "pages 1-5 of 12" in result


def test_read_attachment_finds_the_pages_of_a_word():
    result = call(read_tool("book.pdf", BOOK), file_name="book.pdf", query="SUBJECT7")

    assert "[page 7] …Chapter 7 talks about subject7.…" in result
    assert "[page 8]" not in result


@pytest.mark.parametrize(
    ("arguments", "expected"),
    [
        ({"pages": "13"}, "has 12 pages"),
        ({"pages": "5-2"}, "has 12 pages"),
        ({"pages": "abc"}, "Give 'pages'"),
        ({"query": "nothing like this"}, "was not found"),
        ({"file_name": "other.pdf"}, "No attached file named 'other.pdf'"),
    ],
)
def test_read_attachment_explains_a_request_it_cannot_answer(arguments, expected):
    result = call(read_tool("book.pdf", BOOK), **{"file_name": "book.pdf", **arguments})

    assert expected in result


def test_read_attachment_reads_a_text_file_in_sections():
    text = "word " * 2000  # 10,000 characters: four sections
    tool = read_tool("notes.txt", text.encode(), content_type="text/plain")

    result = call(tool, file_name="notes.txt", pages="2")

    assert result.startswith("'notes.txt', sections 2-2 of 4.")


def test_read_attachment_reads_a_scanned_page_with_ocr_only_when_asked_to_read_it(monkeypatch):
    runs = []

    class Done:
        stdout = "Text of the scan".encode()

    def fake_run(command, **options):
        runs.append(command)
        return Done()

    monkeypatch.setattr(document_module.subprocess, "run", fake_run)
    tool = read_tool("scan.pdf", scanned_pdf(), ocr_languages="eng+vie")

    searched = call(tool, file_name="scan.pdf", query="text")
    read = call(tool, file_name="scan.pdf", pages="1")

    assert "scanned" in searched
    assert len(runs) == 1  # the search did not read the scan
    assert runs[0][runs[0].index("-l") + 1] == "eng+vie"
    assert "[page 1]\nText of the scan" in read


def test_read_attachment_skips_ocr_when_it_is_off(monkeypatch):
    monkeypatch.setattr(
        document_module.subprocess, "run", lambda *a, **k: pytest.fail("OCR must not run")
    )

    result = call(read_tool("scan.pdf", scanned_pdf()), file_name="scan.pdf", pages="1")

    assert "(no text on this page)" in result


def build_messages(files, can_read_more):
    reader = ChatAttachmentReader(Files(files))
    turns = [
        {
            "role": "user",
            "content": "summarize",
            "attachments": [attachment(name, "") for name in files],
        }
    ]
    messages = asyncio.run(reader.messages(turns, "system", can_read_more))
    return messages[1].content[0].text


def test_a_long_file_is_a_preview_only_when_the_model_can_read_more():
    text = ("lorem ipsum " * 2000).encode()  # 24,000 characters

    with_tool = build_messages({"long.txt": text}, can_read_more=True)
    without_tool = build_messages({"long.txt": text}, can_read_more=False)

    assert len(text) > PREVIEW_THRESHOLD_CHARACTERS
    assert f"the first {PREVIEW_CHARACTERS:,} of" in with_tool
    assert 'read_attachment with file_name "long.txt"' in with_tool
    assert len(with_tool) < PREVIEW_CHARACTERS + 400
    assert "Preview" not in without_tool
    assert len(without_tool) > 20_000


def test_a_short_file_is_always_sent_whole():
    result = build_messages({"short.txt": b"hello there"}, can_read_more=True)

    assert result == '[Attached file: "short.txt"]\nhello there\n[End of file: "short.txt"]'


def test_a_scanned_pdf_points_the_model_to_the_tool_when_it_has_one():
    with_tool = build_messages({"scan.pdf": scanned_pdf()}, can_read_more=True)
    without_tool = build_messages({"scan.pdf": scanned_pdf()}, can_read_more=False)

    assert "call read_attachment" in with_tool
    assert "no text to read" in without_tool
