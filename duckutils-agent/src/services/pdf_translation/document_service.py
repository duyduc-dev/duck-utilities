"""Reads the paragraphs of a PDF and builds the translated copy."""

from pathlib import Path
from typing import Any

import pymupdf

from src.core.config import Settings, get_settings
from src.core.exceptions import ValidationError
from src.core.logging import get_logger
from src.services.pdf_translation.layout import (
    LayoutDetector,
    Page,
    PageReader,
    PageWriter,
    ScannedPageReader,
)
from src.services.pdf_translation.temp_folder import new_folder

logger = get_logger(__name__)


class PdfDocumentService:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()

    async def extract(self, local_pdf_path: str, source_language: str = "auto") -> dict[str, Any]:
        """Extract the paragraphs to translate, with their position and style."""
        with pymupdf.open(local_pdf_path) as doc:
            pages = [
                {
                    "page_num": number + 1,
                    **self._extract_page(page, source_language),
                }
                for number, page in enumerate(doc)
            ]
        PageReader.keep_authors(pages)
        PageReader.drop_references(pages)
        if not any(page["text_blocks"] for page in pages):
            raise ValidationError(
                "No text to translate was found in this PDF. "
                "Scanned pages need PDF_TRANSLATION_OCR=true and Tesseract."
            )
        return {
            "pages": pages,
            "total_pages": len(pages),
        }

    def _extract_page(self, page: pymupdf.Page, source_language: str) -> Page:
        path = self.settings.pdf_translation_layout_model_path
        detector = LayoutDetector.load(path) if path else None
        protected = detector.protected(page) if detector else []
        if self.settings.pdf_translation_ocr and ScannedPageReader.is_scanned(page):
            try:
                return ScannedPageReader.extract_page(page, source_language, protected)
            except Exception as exc:
                raise ValidationError(
                    f"OCR failed. Is Tesseract installed with this language? ({exc})"
                ) from exc
        return PageReader.extract_page(page, protected)

    async def rebuild(
        self, local_pdf_path: str, translated_content: dict[str, Any]
    ) -> dict[str, str]:
        """Write the translations into a copy of the original, leaving everything else as it is."""
        output_path = new_folder() / f"translated_{Path(local_pdf_path).name}"
        with pymupdf.open(local_pdf_path) as doc:
            shrunk = sum(
                PageWriter.write_page(doc[index], page["text_blocks"])
                for index, page in enumerate(translated_content["pages"])
            )
            doc.subset_fonts()  # keep only the characters used, or the file gets very large
            doc.save(str(output_path), garbage=4, deflate=True)
        logger.info("pdf_rebuilt", paragraphs_with_smaller_font=shrunk)
        return {
            "output_path": str(output_path),
            "shrunk": shrunk,
        }
