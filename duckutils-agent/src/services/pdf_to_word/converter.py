"""Converts one PDF file to a Word file. Run as its own process by PdfToWordService.

Usage: python -m src.services.pdf_to_word.converter <source.pdf> <output.docx> <language>
The last line printed is JSON: {"page_count", "scanned_pages"} or {"error"}.

pdf2docx cannot read pictures, so each scanned page is first read with Tesseract and typed
onto a blank page. Only the text of such a page is kept.

Two things of pdf2docx are corrected here: it loses the spaces PyMuPDF reports on their own,
and it names fonts of the PDF that Word does not have.
"""

import json
import re
import sys
from pathlib import Path

import docx
import pymupdf
from docx.oxml.ns import qn
from pdf2docx import Converter
from pdf2docx.page.RawPageFitz import RawPageFitz

from src.services.pdf_translation.layout import PageWriter, ScannedPageReader

# fonts that come with Word
_WORD_FONTS = (
    "Arial",
    "Calibri",
    "Cambria",
    "Courier New",
    "Georgia",
    "Segoe UI",
    "Tahoma",
    "Times New Roman",
    "Trebuchet MS",
    "Verdana",
)
# stands for a hyphen to remove: pdf2docx would put a space where it finds nothing
_REMOVED = "\ue000"


def convert(source: str, output: str, language: str) -> dict:
    scanned_pages = 0
    with pymupdf.open(source) as document:
        if document.needs_pass:
            raise ValueError("This PDF is protected by a password.")

        page_count = document.page_count
        for number in range(page_count):
            page = document[number]
            if not ScannedPageReader.is_scanned(page):
                continue

            try:
                paragraphs = ScannedPageReader.extract_page(page, language)["text_blocks"]
            except Exception as exc:
                raise ValueError(
                    f"OCR failed. Is Tesseract installed with this language? ({exc})"
                ) from exc
            if not paragraphs:
                continue  # a photo with nothing to read stays as it is

            # swap the picture of the page for the text read from it
            width, height = page.rect.width, page.rect.height
            document.delete_page(number)
            typed = document.new_page(
                number,
                width=width,
                height=height,
            )
            for paragraph in paragraphs:
                paragraph["translated_text"] = paragraph["text"]
            PageWriter.write_page(typed, paragraphs)
            scanned_pages += 1

        # pdf2docx reads a file, so the typed pages are saved first
        if scanned_pages:
            source = str(Path(output).with_suffix(".typed.pdf"))
            document.save(source, garbage=4, deflate=True)

        # what the text says, and the Word font to use for each font of the PDF
        words: set[str] = set()
        fonts: dict[str, str] = {}
        for page in document:
            words.update(re.findall(r"[^\W\d_]+", page.get_text().lower()))

            for block in page.get_text("dict")["blocks"]:
                for span in (s for line in block.get("lines", []) for s in line["spans"]):
                    # pdf2docx names a font by what comes before the dash
                    name = re.sub(r"[^a-z]", "", span["font"].split("-")[0].lower())
                    same = [f for f in _WORD_FONTS if name.startswith(f.replace(" ", "").lower())]
                    if same:
                        fonts[name] = same[0]
                    elif "math" in name or name.startswith("txsy"):
                        fonts[name] = "Cambria Math"
                    elif span["flags"] & 8:  # fixed width
                        fonts[name] = "Courier New"
                    elif span["flags"] & 4:  # serif
                        fonts[name] = "Times New Roman"
                    else:
                        fonts[name] = "Arial"

    read_text = RawPageFitz._preprocess_text

    def read_whole_words(raw_page, **settings):
        blocks = read_text(raw_page, **settings)
        for block in blocks:
            # a space reported on its own is lost, so it joins the text before it
            for line in block["lines"]:
                spans: list = []
                for span in line["spans"]:
                    if spans and all(char["c"].isspace() for char in span["chars"]):
                        spans[-1]["chars"] += span["chars"]
                        spans[-1]["bbox"] = tuple(
                            pymupdf.Rect(spans[-1]["bbox"]) | pymupdf.Rect(span["bbox"])
                        )
                    else:
                        spans.append(span)
                line["spans"] = spans

        # "hypo-" + "thesis" becomes one word, if the document also writes it as one
        lines = [line for block in blocks for line in block["lines"]]
        for line, following in zip(lines, lines[1:]):
            chars = [char for span in line["spans"] for char in span["chars"]]
            head = re.search(r"([^\W\d_]+)-$", "".join(char["c"] for char in chars))
            tail = re.match(
                r"[^\W\d_]+",
                "".join(char["c"] for span in following["spans"] for char in span["chars"]),
            )
            if head and tail and (head[1] + tail[0]).lower() in words:
                chars[-1]["c"] = _REMOVED
        return blocks

    word = Converter(source)
    RawPageFitz._preprocess_text = read_whole_words
    try:
        # a page that cannot be converted fails the run instead of going missing
        word.convert(output, ignore_page_error=False)
    finally:
        RawPageFitz._preprocess_text = read_text
        word.close()

    # a font Word lacks is replaced by one of any width, so name one that it has
    result = docx.Document(output)
    for element in result.element.body.iter(qn("w:rFonts")):
        name = re.sub(r"[^a-z]", "", (element.get(qn("w:ascii")) or "").split("-")[0].lower())
        if name in fonts:
            for kind in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
                element.set(qn(kind), fonts[name])
    for element in result.element.body.iter(qn("w:t")):
        if element.text and _REMOVED in element.text:
            element.text = element.text.replace(_REMOVED, "")
    result.save(output)

    return {
        "page_count": page_count,
        "scanned_pages": scanned_pages,
    }


if __name__ == "__main__":
    try:
        result = convert(*sys.argv[1:4])
    except Exception as exc:
        result = {"error": str(exc) or type(exc).__name__}
    print("\n" + json.dumps(result))
