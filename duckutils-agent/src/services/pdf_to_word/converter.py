"""Converts one PDF file to a Word file that looks like it. Run as its own process by PdfToWordService.

Usage: python -m src.services.pdf_to_word.converter <source.pdf> <output.docx> <language>
The last line printed is JSON: {"page_count", "scanned_pages"} or {"error"}.

Each PDF page becomes one Word page of the same size:
- the text sits in text boxes where it is on the page. Running text is a real paragraph that
  wraps again when edited; short or centered lines are kept one by one;
- everything else (figures, table lines, colored areas, rotated text) is a picture behind it.

A scanned page is first read with Tesseract: the words in the picture are covered and typed again.
"""

import io
import json
import re
import sys
from xml.sax.saxutils import escape

import docx
import pymupdf
from docx.enum.section import WD_SECTION
from docx.oxml import parse_xml
from docx.shared import Pt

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
_NAMESPACES = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:v="urn:schemas-microsoft-com:vml" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
)
# some PDFs name a space with this control character
_BROKEN_SPACE = "\x03"
_NOT_ALLOWED_IN_WORD = re.compile(r"[\x00-\x08\x0b-\x1f\ud800-\udfff￾￿]")
_BEHIND_TEXT = -251650000
_PICTURE_DPI = 150


def convert(source: str, output: str, language: str) -> dict:
    word = docx.Document()
    scanned_pages = 0
    shapes = 0
    # to measure how wide a line would be in the Word font, with the closest built-in font
    measures = {
        name: pymupdf.Font(name)
        for name in ("tiro", "tibo", "tiit", "tibi", "helv", "hebo", "heit", "hebi", "cour")
    }

    def floating(box, z_index: int, content: str):
        """A shape at a fixed place of the page."""
        nonlocal shapes
        shapes += 1
        return parse_xml(
            f'<w:r {_NAMESPACES}><w:pict><v:rect id="shape{shapes}" stroked="f" filled="f" '
            f'style="position:absolute;margin-left:{box.x0:.2f}pt;margin-top:{box.y0:.2f}pt;'
            f"width:{box.width:.2f}pt;height:{box.height:.2f}pt;z-index:{z_index};"
            "mso-position-horizontal-relative:page;mso-position-vertical-relative:page\">"
            f"{content}</v:rect></w:pict></w:r>"
        )

    with pymupdf.open(source) as document:
        if document.needs_pass:
            raise ValueError("This PDF is protected by a password.")
        page_count = document.page_count
        # the words of the document, to know if "hypo-" + "thesis" is one word
        words = {
            word_found
            for page in document
            for word_found in re.findall(r"[^\W\d_]+", page.get_text().lower())
        }

        for number, page in enumerate(document):
            page.remove_rotation()  # so that text and picture use the same coordinates

            # a scanned page: cover the words of the picture and type them as real text
            if ScannedPageReader.is_scanned(page):
                try:
                    paragraphs = ScannedPageReader.extract_page(page, language)["text_blocks"]
                except Exception as exc:
                    raise ValueError(
                        f"OCR failed. Is Tesseract installed with this language? ({exc})"
                    ) from exc

                # a photo with nothing to read stays as it is
                if paragraphs:
                    for paragraph in paragraphs:
                        paragraph["translated_text"] = paragraph["text"]
                    PageWriter.write_page(page, paragraphs)
                    scanned_pages += 1

            # the visible horizontal lines of text
            flags = pymupdf.TEXTFLAGS_DICT & ~(
                pymupdf.TEXT_PRESERVE_IMAGES | pymupdf.TEXT_PRESERVE_LIGATURES
            )
            lines = []
            for block_number, block in enumerate(page.get_text("dict", flags=flags)["blocks"]):
                for line in block.get("lines", []):
                    spans = [span for span in line["spans"] if span.get("alpha", 255) > 0]
                    text = "".join(span["text"] for span in spans).replace(_BROKEN_SPACE, " ")
                    if line["dir"] != (1.0, 0.0) or not text.strip():
                        continue

                    # a line the PDF stores in several pieces is put back together
                    box = pymupdf.Rect(line["bbox"])
                    previous = lines[-1] if lines else None
                    if previous and previous["block"] == block_number:
                        size = spans[0]["size"]
                        same_height = abs(box.y1 - previous["box"].y1) < size * 0.3
                        gap = box.x0 - previous["box"].x1
                        if same_height and -1 <= gap < size:
                            previous["box"] |= box
                            previous["spans"] += spans
                            continue

                    lines.append(
                        {
                            "block": block_number,
                            "box": box,
                            "spans": spans,
                        }
                    )

            # lines that follow each other in a paragraph share one box
            groups: list[list[dict]] = []
            for line in lines:
                previous = groups[-1][-1] if groups else None
                follows = False
                if previous and previous["block"] == line["block"]:
                    step = line["box"].y0 - previous["box"].y0
                    is_next_line = 0.8 <= step / previous["box"].height <= 1.5
                    is_below = (
                        line["box"].x0 < previous["box"].x1 and line["box"].x1 > previous["box"].x0
                    )
                    follows = is_next_line and is_below
                if follows:
                    groups[-1].append(line)
                else:
                    groups.append([line])

            # the picture behind: the page without those lines
            for line in lines:
                page.add_redact_annot(line["box"] + (0, 1, 0, -1), fill=False)
            page.apply_redactions(
                images=pymupdf.PDF_REDACT_IMAGE_NONE,
                graphics=pymupdf.PDF_REDACT_LINE_ART_NONE,
            )
            picture = page.get_pixmap(dpi=_PICTURE_DPI)
            is_blank = picture.is_unicolor and picture.pixel(0, 0) == (255, 255, 255)

            # a Word page of the same size, without margins
            section = word.sections[0] if number == 0 else word.add_section(WD_SECTION.NEW_PAGE)
            section.page_width = Pt(page.rect.width)
            section.page_height = Pt(page.rect.height)
            section.left_margin = section.right_margin = 0
            section.top_margin = section.bottom_margin = 0
            section.header_distance = section.footer_distance = 0
            # a new paragraph: the last one still belongs to the page before
            anchor = word.add_paragraph()

            if not is_blank:
                image_id, _ = word.part.get_or_add_image(io.BytesIO(picture.tobytes("png")))
                anchor._p.append(
                    floating(page.rect, _BEHIND_TEXT, f'<v:imagedata r:id="{image_id}"/>')
                )

            for group in groups:
                left = min(line["box"].x0 for line in group)
                right = max(line["box"].x1 for line in group)

                # lines of running text go together: the next line starts at the same left edge,
                # and its first word had no room left on the line before
                paragraphs: list[list[dict]] = []
                for line in group:
                    current = paragraphs[-1] if paragraphs else None
                    continues = False
                    if current:
                        first, last = current[0]["box"], current[-1]["box"]
                        size = current[0]["spans"][0]["size"]
                        is_prose = right - left > size * 15  # not a narrow column of a table
                        text = "".join(span["text"] for span in line["spans"])
                        text = text.replace(_BROKEN_SPACE, " ").strip()
                        first_word = (text.split() or [""])[0]
                        word_width = line["box"].width * (len(first_word) + 1) / max(1, len(text))
                        is_full = last.x1 >= right - 3 or last.x1 + word_width > right
                        if len(current) > 1:
                            lines_up = abs(line["box"].x0 - current[1]["box"].x0) <= 3
                        else:
                            marker = current[0]["spans"][0]["text"].lstrip()[:1]
                            hanging = marker in ("[", "•", "-") and line["box"].x0 - first.x0 < size * 4
                            lines_up = line["box"].x0 <= first.x0 + 3 or hanging
                        continues = is_prose and is_full and lines_up
                    if continues:
                        current.append(line)
                    else:
                        paragraphs.append([line])

                paragraphs_xml = ""
                previous_top = None
                for paragraph in paragraphs:
                    flows = len(paragraph) > 1
                    justified = flows and all(line["box"].x1 >= right - 3 for line in paragraph[:-1])
                    styles = []  # one entry for each piece of text with its own style
                    for index, line in enumerate(paragraph):
                        line_start = len(styles)
                        # the baseline of the biggest text; smaller text may be raised or lowered
                        main = max(line["spans"], key=lambda span: span["size"])
                        natural_width = 0.0
                        for span in line["spans"]:
                            text = span["text"].replace(_BROKEN_SPACE, " ")
                            text = _NOT_ALLOWED_IN_WORD.sub("", text)
                            name = span["font"].lower()
                            plain_name = re.sub(r"[^a-z]", "", name.split("-")[0])
                            bold = bool(span["flags"] & 16) or any(
                                mark in name for mark in ("bold", "medi", "cmbx")
                            )
                            italic = bool(span["flags"] & 2) or any(
                                mark in name for mark in ("ital", "obli", "cmmi")
                            )
                            is_math = "math" in name or name.startswith(
                                ("cmsy", "cmmi", "cmex", "txsy")
                            )
                            same = [
                                font
                                for font in _WORD_FONTS
                                if plain_name.startswith(font.replace(" ", "").lower())
                            ]

                            if same:
                                family = same[0]
                            elif is_math:
                                family = "Cambria Math"
                            elif span["flags"] & 8:  # fixed width
                                family = "Courier New"
                            elif span["flags"] & 4:  # serif
                                family = "Times New Roman"
                            else:
                                family = "Arial"

                            if family == "Courier New":
                                measure = "cour"
                            elif span["flags"] & 4:
                                measure = {
                                    (False, False): "tiro",
                                    (True, False): "tibo",
                                    (False, True): "tiit",
                                    (True, True): "tibi",
                                }[(bold, italic)]
                            else:
                                measure = {
                                    (False, False): "helv",
                                    (True, False): "hebo",
                                    (False, True): "heit",
                                    (True, True): "hebi",
                                }[(bold, italic)]
                            natural_width += measures[measure].text_length(
                                text, fontsize=span["size"]
                            )

                            styles.append(
                                {
                                    "text": text,
                                    "family": family,
                                    "bold": bold,
                                    "italic": italic,
                                    "color": span["color"],
                                    "raised": main["origin"][1] - span["origin"][1],
                                    "size": span["size"],
                                }
                            )
                        # squeeze or stretch the characters so the line is as long as in the PDF.
                        # In running text each line keeps its own width, so Word wraps where the
                        # PDF did; a little tighter, so that no line wraps a word early
                        scale = 100
                        if natural_width:
                            scale = round(100 * line["box"].width / natural_width) - flows
                            scale = max(60, min(160, scale))
                        for style in styles[line_start:]:
                            style["scale"] = scale

                        # join with the next line: a space, or the two halves of a cut word
                        if index == len(paragraph) - 1:
                            continue
                        ending = styles[-1]["text"].rstrip()
                        head = re.search(r"([^\W\d_]+)-$", ending)
                        following = "".join(span["text"] for span in paragraph[index + 1]["spans"])
                        tail = re.match(r"[^\W\d_]+", following)

                        # ragged text: where the next word would nearly fit, Word could pull it
                        # up, so the line break of the PDF is kept there
                        next_word = (following.replace(_BROKEN_SPACE, " ").split() or [""])[0]
                        next_width = measures["tiro"].text_length(
                            " " + next_word, fontsize=main["size"]
                        )
                        next_width *= styles[-1]["scale"] / 100
                        keep_break = (
                            not justified and line["box"].x1 + next_width <= right + main["size"]
                        )
                        if head and tail and (head[1] + tail[0]).lower() in words:
                            styles[-1]["text"] = ending[:-1]
                            styles[-1]["soft_hyphen"] = True  # shown only if Word cuts there
                        elif ending.endswith("-"):
                            styles[-1]["text"] = ending
                        elif keep_break:
                            styles[-1]["text"] = ending
                            styles[-1]["line_break"] = True
                        else:
                            styles[-1]["text"] = ending + " "

                    runs = ""
                    for style in styles:
                        family = style["family"]
                        properties = (
                            f'<w:rFonts w:ascii="{family}" w:hAnsi="{family}" w:cs="{family}"/>'
                            + ("<w:b/>" if style["bold"] else "")
                            + ("<w:i/>" if style["italic"] else "")
                            + f'<w:color w:val="{style["color"]:06X}"/>'
                            + f'<w:w w:val="{style["scale"]}"/>'
                            + f'<w:position w:val="{round(style["raised"] * 2)}"/>'
                            + f'<w:sz w:val="{max(2, round(style["size"] * 2))}"/>'
                        )
                        runs += (
                            f"<w:r><w:rPr>{properties}</w:rPr>"
                            f'<w:t xml:space="preserve">{escape(style["text"])}</w:t>'
                            + ("<w:softHyphen/>" if style.get("soft_hyphen") else "")
                            + ("<w:br/>" if style.get("line_break") else "")
                            + "</w:r>"
                        )

                    # the height of each line, and the space left above the paragraph
                    top = paragraph[0]["box"].y0
                    size = max(span["size"] for span in paragraph[0]["spans"])
                    step = size * 1.15 if previous_top is None else top - previous_top
                    if flows:
                        height = (paragraph[-1]["box"].y0 - top) / (len(paragraph) - 1)
                        space_before = max(0, step - height) if previous_top is not None else 0
                    else:
                        height = step
                        space_before = 0
                    previous_top = paragraph[-1]["box"].y0

                    # running text fills the box; a single line may go a little past it
                    if flows:
                        body_left = paragraph[1]["box"].x0
                        indent = (
                            f'<w:ind w:left="{round((body_left - left) * 20)}" w:right="0" '
                            + (
                                f'w:firstLine="{round((paragraph[0]["box"].x0 - body_left) * 20)}"/>'
                                if paragraph[0]["box"].x0 >= body_left
                                else f'w:hanging="{round((body_left - paragraph[0]["box"].x0) * 20)}"/>'
                            )
                            + f'<w:jc w:val="{"both" if justified else "left"}"/>'
                        )
                    else:
                        indent = (
                            f'<w:ind w:left="{round((paragraph[0]["box"].x0 - left) * 20)}" '
                            'w:right="-200"/>'
                        )
                    paragraphs_xml += (
                        "<w:p><w:pPr>"
                        f'<w:spacing w:before="{round(space_before * 20)}" w:after="0" '
                        f'w:line="{round(height * 20)}" w:lineRule="exact"/>'
                        f"{indent}</w:pPr>{runs}</w:p>"
                    )

                first, last = group[0]["box"], group[-1]["box"]
                box = pymupdf.Rect(
                    left,
                    first.y0 - first.height * 0.04,
                    right + 2,
                    last.y1 + last.height,  # room for a line more after editing
                )
                anchor._p.append(
                    floating(
                        box,
                        shapes + 1,
                        '<v:textbox inset="0,0,0,0">'
                        f"<w:txbxContent>{paragraphs_xml}</w:txbxContent></v:textbox>",
                    )
                )

    word.save(output)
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
