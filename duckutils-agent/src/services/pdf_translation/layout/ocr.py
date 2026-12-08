"""Reads the paragraphs of a scanned page with the Tesseract program, which must be installed.

The program is run directly, not through PyMuPDF: it finds the columns of a page, while
PyMuPDF's OCR reads straight across them.
"""

import subprocess
from statistics import mean, median

import pymupdf

from src.services.pdf_translation.layout.model import Page
from src.services.pdf_translation.layout.paragraphs import ParagraphBuilder
from src.services.pdf_translation.layout.placement import Placement
from src.services.pdf_translation.layout.shapes import BlockShape

# Source language code -> Tesseract language data; "auto" is read as English
_LANGUAGES = {
    "de": "deu",
    "en": "eng",
    "es": "spa",
    "fr": "fra",
    "ja": "jpn",
    "ko": "kor",
    "vi": "vie",
    "zh": "chi_sim",
}
_DPI = 300
_CONFIDENCE = 60  # below this average, a "paragraph" is mostly noise from a picture
_TIMEOUT_SECONDS = 120


class ScannedPageReader:
    """Call from outside: is_scanned, extract_page."""

    @staticmethod
    def is_scanned(page: pymupdf.Page) -> bool:
        return not page.get_text().strip() and bool(page.get_image_info())

    @staticmethod
    def extract_page(page: pymupdf.Page, source_language: str, protected: list = ()) -> Page:
        # what Tesseract sees on a picture of the page
        language = _LANGUAGES.get(source_language.lower(), "eng")
        picture = page.get_pixmap(dpi=_DPI, alpha=False).tobytes("png")
        output = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", language, "--dpi", str(_DPI), "tsv"],
            input=picture,
            capture_output=True,
            check=True,
            timeout=_TIMEOUT_SECONDS,
        ).stdout.decode()

        # words by paragraph and line
        found: dict[tuple, dict[str, list]] = {}  # (block, paragraph) -> line -> words
        for row in output.splitlines()[1:]:
            fields = row.split("\t")
            if len(fields) != 12 or fields[0] != "5" or not fields[11].strip():  # level 5 is a word
                continue
            left, top, width, height = (int(value) * 72 / _DPI for value in fields[6:10])
            found.setdefault((fields[2], fields[3]), {}).setdefault(fields[4], []).append(
                (fields[11], (left, top, left + width, top + height), float(fields[10]))
            )

        # lines like those of a PDF, with their confidence
        read = []
        for lines in found.values():
            boxes = [
                (
                    min(w[1][0] for w in words),
                    min(w[1][1] for w in words),
                    max(w[1][2] for w in words),
                    max(w[1][3] for w in words),
                )
                for words in lines.values()
            ]
            size = median(box[3] - box[1] for box in boxes)
            read.append(
                (
                    # OCR cannot tell the type face or its color reliably
                    [
                        {
                            "bbox": box,
                            "dir": (1.0, 0.0),
                            "spans": [
                                {
                                    "text": " ".join(w[0] for w in words),
                                    "bbox": box,
                                    "size": size,
                                    "font": "",
                                    "flags": 4,
                                    "color": 0,
                                }
                            ],
                        }
                        for words, box in zip(lines.values(), boxes)
                    ],
                    mean(word[2] for words in lines.values() for word in words),
                )
            )

        paragraphs = []
        for lines, confidence in read:
            box = (
                min(l["bbox"][0] for l in lines),
                min(l["bbox"][1] for l in lines),
                max(l["bbox"][2] for l in lines),
                max(l["bbox"][3] for l in lines),
            )
            if confidence < _CONFIDENCE or BlockShape.covered(box, protected):
                continue
            paragraph = ParagraphBuilder.build(lines)
            if paragraph is None:
                continue
            paragraph.update(
                bars=[],
                erase=[],
                small_caps=[],
                header=False,
                scanned=True,
            )
            paragraphs.append(paragraph)
        Placement.set_alignment(paragraphs, page.rect)
        Placement.set_room(paragraphs, [tuple(p["bbox"]) for p in paragraphs], page.rect)
        return {"text_blocks": paragraphs}
