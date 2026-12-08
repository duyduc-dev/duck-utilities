"""PDF to Word: the converter, and the workflow from payload to saved file."""

import asyncio
import shutil

import docx
import pymupdf
import pytest
from docx.oxml.ns import qn

from src.agents.common.deps import AppDeps
from src.core.config import Settings
from src.core.exceptions import ValidationError
from src.models import JobStatus
from src.orchestrator.graph import build_orchestrator
from src.services.pdf_to_word import converter
from src.services.pdf_to_word.conversion_service import PdfToWordService
from src.services.pdf_translation.layout import PageReader
from src.services.run_record_service import RunRecordService
from tests.test_pdf_layout import ROMAN, write
from tests.test_runs import stored

SENTENCE = "The quick brown fox jumps over the lazy dog"


def make_pdf(path, **save_options):
    document = pymupdf.open()
    write(document.new_page(), 60, 100, (SENTENCE, ROMAN))
    document.save(path, **save_options)
    return str(path)


def make_scan(path):
    original = pymupdf.open().new_page()
    write(original, 60, 100, (SENTENCE, ROMAN), size=18)
    original.draw_rect((60, 300, 300, 400), fill=(0, 0.4, 0.8))  # a figure, besides the words
    scan = pymupdf.open()
    scan.new_page().insert_image(original.rect, pixmap=original.get_pixmap(dpi=200))
    scan.save(path)
    return str(path)


def word_lines(path) -> list:
    """The paragraphs inside the text boxes, one for each line of the PDF."""
    body = docx.Document(path).element.body
    return [p for box in body.iter(qn("w:txbxContent")) for p in box.iter(qn("w:p"))]


def word_text(path) -> str:
    return "\n".join("".join(t.text or "" for t in line.iter(qn("w:t"))) for line in word_lines(path))


def test_the_workflow_saves_a_word_file(tmp_path):
    make_pdf(tmp_path / "a.pdf")
    settings = Settings(
        _env_file=None,
        file_storage_mode="local",
        file_storage_root_path=str(tmp_path),
    )
    graph = build_orchestrator(deps=AppDeps(settings=settings))
    state = {
        "message": "",
        "user_id": None,
        "run_id": "run",
        "workflow": "pdf_to_word",
        "payload": {
            "local_path": "a.pdf",
            "target_bucket": "out",
            "target_path": "a.docx",
        },
    }

    result = asyncio.run(graph.ainvoke(state))["results"]["pdf_to_word"]

    assert result["status"] == "completed"
    assert result["target_path"] == "a.docx"
    assert result["page_count"] == 1
    assert result["scanned_pages"] == 0
    assert SENTENCE in word_text(tmp_path / "out" / "a.docx")


def test_a_password_protected_pdf_is_refused(tmp_path):
    path = make_pdf(
        tmp_path / "locked.pdf",
        encryption=pymupdf.PDF_ENCRYPT_AES_256,
        user_pw="secret",
    )

    with pytest.raises(ValidationError, match="password"):
        asyncio.run(PdfToWordService().convert(path))


def test_a_scanned_page_is_typed_before_converting(tmp_path, monkeypatch):
    # stands in for Tesseract: what it would read on the page
    original = pymupdf.open().new_page()
    write(original, 60, 100, (SENTENCE, ROMAN), size=18)
    paragraphs = PageReader.extract_page(original)["text_blocks"]
    for paragraph in paragraphs:
        paragraph["scanned"] = True
    monkeypatch.setattr(
        converter.ScannedPageReader,
        "extract_page",
        lambda page, language: {"text_blocks": paragraphs},
    )
    source = make_scan(tmp_path / "scan.pdf")

    result = converter.convert(source, str(tmp_path / "scan.docx"), "en")

    assert result == {
        "page_count": 1,
        "scanned_pages": 1,
    }
    assert "quick brown fox" in word_text(tmp_path / "scan.docx")
    # the scanned picture is kept behind the typed words
    assert "<v:imagedata" in docx.Document(tmp_path / "scan.docx").element.body.xml


@pytest.mark.skipif(not shutil.which("tesseract"), reason="Tesseract is not installed")
def test_a_real_scan_becomes_editable_text(tmp_path):
    result = asyncio.run(PdfToWordService().convert(make_scan(tmp_path / "scan.pdf"), "en"))

    assert result["scanned_pages"] == 1
    assert "quick brown fox" in word_text(result["output_path"])


@pytest.mark.skipif(bool(shutil.which("tesseract")), reason="Tesseract is installed")
def test_a_scan_without_tesseract_says_so(tmp_path):
    with pytest.raises(ValidationError, match="Tesseract"):
        asyncio.run(PdfToWordService().convert(make_scan(tmp_path / "scan.pdf")))


def test_the_run_record_counts_the_pages_of_a_conversion():
    run = stored(JobStatus.COMPLETED, [])
    run.job.job_type = "pdf_to_word"
    run.job.result = {"page_count": 3}

    record = RunRecordService._record(run)

    assert record["page_count"] == 3
    assert [step["label"] for step in record["steps"]] == [
        "Download PDF",
        "Convert to Word",
        "Upload Word file",
    ]


def test_each_page_keeps_its_size_and_text_its_place(tmp_path):
    document = pymupdf.open()
    for width in (612, 842):
        page = document.new_page(width=width, height=700)
        write(page, 60, 100, ("first line of a paragraph", ROMAN))
        write(page, 60, 112, ("second line of it", ROMAN))
        page.draw_line((60, 200), (400, 200))
    document.save(tmp_path / "a.pdf")

    converter.convert(str(tmp_path / "a.pdf"), str(tmp_path / "a.docx"), "en")

    word = docx.Document(tmp_path / "a.docx")
    assert [round(section.page_width.pt) for section in word.sections] == [612, 842]
    xml = word.element.body.xml
    assert xml.count("<v:imagedata") == 2  # the drawn line stays, as a picture behind the text
    assert xml.count("<w:txbxContent") == 2  # the two lines of a paragraph share a box
    assert xml.count("margin-left:60.00pt") == 2
    assert word_text(tmp_path / "a.docx").splitlines()[:2] == [
        "first line of a paragraph",
        "second line of it",
    ]
    fonts = {
        fonts.get(qn("w:ascii")) for fonts in word.element.body.iter(qn("w:rFonts"))
    }
    assert fonts == {"Times New Roman"}


def test_running_text_becomes_one_paragraph(tmp_path):
    text = "a hypothesis is tested again and again until the whole of it is a hypo-"
    document = pymupdf.open()
    page = document.new_page()
    write(page, 60, 100, (text, ROMAN))
    right = page.get_text("dict")["blocks"][0]["lines"][0]["bbox"][2]
    page.insert_text((60, 112), "thesis that nobody doubts any more, or so", fontsize=10)
    document.save(tmp_path / "a.pdf")
    assert right > 300  # wide enough to count as running text

    converter.convert(str(tmp_path / "a.pdf"), str(tmp_path / "a.docx"), "en")

    lines = word_lines(tmp_path / "a.docx")
    assert len(lines) == 1
    assert "is a hypothesis that nobody doubts" in word_text(tmp_path / "a.docx")
