"""PDF to Word: the converter, and the workflow from payload to saved file."""

import asyncio
import shutil

import docx
import pymupdf
import pytest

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
    scan = pymupdf.open()
    scan.new_page().insert_image(original.rect, pixmap=original.get_pixmap(dpi=200))
    scan.save(path)
    return str(path)


def word_text(path) -> str:
    return " ".join(paragraph.text for paragraph in docx.Document(path).paragraphs)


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


def test_spaces_reported_on_their_own_and_split_words_are_kept(tmp_path):
    document = pymupdf.open()
    page = document.new_page()
    write(page, 60, 100, ("a hypothesis about words that are cut at the end: hypo-", ROMAN))
    write(page, 60, 112, ("thesis and a well-", ROMAN))
    write(page, 60, 124, ("known one", ROMAN))
    document.save(tmp_path / "a.pdf")

    converter.convert(str(tmp_path / "a.pdf"), str(tmp_path / "a.docx"), "en")

    # these short lines keep their line breaks, so they are taken out to compare words
    text = word_text(tmp_path / "a.docx").replace("\n", "")
    assert text.count("hypothesis") == 2
    assert "well-known" in text
    fonts = {run.font.name for p in docx.Document(tmp_path / "a.docx").paragraphs for run in p.runs}
    assert fonts - {None} == {"Times New Roman"}
