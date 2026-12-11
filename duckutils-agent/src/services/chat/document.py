"""A file attached to the chat, read by page: a PDF page, or 3,000 characters of a text file.

Both `ChatAttachmentReader` (the preview of a long file) and `read_attachment` (the pages the model
asks for) use it. A scanned PDF page has no text: it is read with Tesseract, one page when asked,
because OCR of a whole book would take many minutes.
"""

import subprocess
from types import TracebackType

import pymupdf

_TEXT_EXTENSIONS = {"txt", "md", "markdown", "csv"}
_SECTION_CHARACTERS = 3000
_OCR_DPI = 200
_OCR_TIMEOUT_SECONDS = 120


class ChatDocument:
    """Use as a context manager. Pages are numbered from 1."""

    def __init__(
        self,
        name: str,
        content_type: str,
        data: bytes,
        ocr_languages: str = "",
    ):
        extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        self.ocr_languages = ocr_languages  # Tesseract languages, e.g. "eng+vie"; empty = no OCR
        self._pdf: pymupdf.Document | None = None
        self._sections: list[str] = []

        if extension == "pdf" or content_type.startswith("application/pdf"):
            self._pdf = pymupdf.open(stream=data, filetype="pdf")
        elif extension in _TEXT_EXTENSIONS or content_type.startswith("text/"):
            text = data.decode("utf-8", errors="replace").strip()
            self._sections = [
                text[start : start + _SECTION_CHARACTERS]
                for start in range(0, len(text), _SECTION_CHARACTERS)
            ]
        else:
            raise ValueError("this file type cannot be read")

    def __enter__(self) -> "ChatDocument":
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        if self._pdf:
            self._pdf.close()

    @property
    def page_count(self) -> int:
        return self._pdf.page_count if self._pdf else len(self._sections)

    @property
    def unit(self) -> str:
        return "page" if self._pdf else "section"

    def text_layer(self, number: int) -> str:
        """The text the file holds for this page, without OCR."""
        if self._pdf:
            return self._pdf[number - 1].get_text().strip()

        return self._sections[number - 1]

    def page_text(self, number: int) -> str:
        """Like `text_layer`, but a scanned PDF page is read with Tesseract when it is enabled."""
        text = self.text_layer(number)
        if text or not self._pdf or not self.ocr_languages:
            return text

        page = self._pdf[number - 1]
        if not page.get_image_info():
            return ""

        picture = page.get_pixmap(dpi=_OCR_DPI, alpha=False).tobytes("png")
        result = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", self.ocr_languages, "--dpi", str(_OCR_DPI)],
            input=picture,
            capture_output=True,
            check=True,
            timeout=_OCR_TIMEOUT_SECONDS,
        )
        return result.stdout.decode("utf-8", errors="replace").strip()
