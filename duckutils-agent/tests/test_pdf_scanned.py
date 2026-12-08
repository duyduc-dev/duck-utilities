"""Scanned pages and areas protected by the layout model."""

import asyncio
import shutil

import pymupdf
import pytest

from src.core.config import get_settings
from src.services.pdf_translation.document_service import PdfDocumentService
from src.services.pdf_translation.layout import LayoutDetector, PageReader
from tests.test_pdf_layout import ROMAN, write


def test_protected_area_is_left_alone():
    page = pymupdf.open().new_page()
    write(page, 50, 100, ("A short line of ordinary text", ROMAN))
    assert PageReader.extract_page(page, [pymupdf.Rect(40, 80, 400, 120)])["text_blocks"] == []
    assert PageReader.extract_page(page, [pymupdf.Rect(50, 95, 60, 100)])["text_blocks"]


def test_missing_layout_model_falls_back_to_the_rules():
    assert LayoutDetector.load("no/such/model.onnx") is None


@pytest.mark.skipif(not shutil.which("tesseract"), reason="Tesseract is not installed")
def test_scanned_page_is_read_and_painted_over(tmp_path):
    original = pymupdf.open().new_page()
    write(
        original,
        60,
        100,
        ("The quick brown fox jumps over the lazy dog", ROMAN),
        size=18,
    )
    scan = pymupdf.open()
    scan.new_page().insert_image(original.rect, pixmap=original.get_pixmap(dpi=200))
    path = tmp_path / "scan.pdf"
    scan.save(path)
    service = PdfDocumentService(
        get_settings().model_copy(
            update={
                "pdf_translation_ocr": True,
                "pdf_translation_layout_model_path": "",
            }
        )
    )

    content = asyncio.run(service.extract(str(path), "en"))
    paragraph = content["pages"][0]["text_blocks"][0]
    assert "quick brown fox" in paragraph["text"] and paragraph["scanned"]

    paragraph["translated_text"] = "Con cáo nâu"
    built = asyncio.run(service.rebuild(str(path), content))
    with pymupdf.open(built["output_path"]) as result:
        page = result[0]
        assert "Con cáo nâu" in page.get_text()
        reread = page.get_textpage_ocr(dpi=200, full=True)
        assert "quick brown" not in page.get_text(textpage=reread)
