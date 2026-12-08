"""Turns the lines of a block into paragraphs to translate."""

import re
from collections import Counter

import pymupdf

from src.services.pdf_translation.layout.shapes import BlockShape
from src.services.pdf_translation.layout.text import SpanText

_BOLD, _ITALIC, _SERIF = 16, 2, 4
_MATH_FONT = re.compile(r"CMMI|CMSY|CMEX|MSBM|MSAM|Math|Symbol")
_REFERENCE = re.compile(r"^\[\d+\]\s")
# How to cite this paper: translated, nobody could look it up
_CITATION = re.compile(r"^(ACM Reference Format|How to cite|Cite this)\b", re.IGNORECASE)
_WORD = re.compile(r"[^\W\d_]{2,}")
_EMAIL_OR_URL = re.compile(r"\S+@\S+|https?://\S+|www\.\S+")
_LIST_MARKER = re.compile(r"^(\(\d{1,2}\)|\([a-z]\)|•|–\s)")


class ParagraphBuilder:
    """Turns the lines of a block into paragraphs to translate."""

    @staticmethod
    def split(lines: list) -> list[list]:
        """Split a block where a line is indented, which starts a new paragraph."""
        if any(_LIST_MARKER.match(SpanText.text(line).strip()) for line in lines):
            groups = [[lines[0]]]  # one paragraph per item, whatever its indent
            for line in lines[1:]:
                if _LIST_MARKER.match(SpanText.text(line).strip()):
                    groups.append([])
                groups[-1].append(line)
            return groups
        left = min(line["bbox"][0] for line in lines)
        at_left = sum(line["bbox"][0] - left < 2 for line in lines)
        if at_left < len(lines) / 2:  # centered text: indents mean nothing
            return [lines]
        groups = [[lines[0]]]
        for previous, line in zip(lines, lines[1:]):
            indent = line["bbox"][0] - left
            if 6 < indent < 30 and not BlockShape.share_a_row(previous["bbox"], line["bbox"]):
                groups.append([])
            groups[-1].append(line)
        return groups

    @staticmethod
    def build(lines: list) -> dict | None:
        spans = [span for line in lines for span in line["spans"] if span["text"].strip()]
        text = SpanText.join(lines)  # without marks, to decide whether to translate it at all
        total = sum(len(span["text"]) for span in spans)

        # not translated: references, citation formats, bare addresses and formulas
        if (
            not total
            or _REFERENCE.match(text)
            or _CITATION.match(text)
            or not _WORD.search(_EMAIL_OR_URL.sub("", text))
        ):
            return None
        if sum(len(s["text"]) for s in spans if _MATH_FONT.search(s["font"])) > total / 3:
            return None

        # style of the paragraph, and of the words that differ from it
        def mostly(test) -> bool:
            return sum(len(s["text"]) for s in spans if test(s)) > total / 2

        bold, italic = mostly(SpanText.is_bold), mostly(SpanText.is_italic)

        def style(span) -> str:
            if _MATH_FONT.search(span["font"]):
                return ""
            if not bold and SpanText.is_bold(span):
                return "b"
            return "i" if not italic and SpanText.is_italic(span) else ""

        text = SpanText.join(lines, style)

        # colors, size and line positions
        main_color = max(spans, key=lambda s: len(s["text"]))["color"]
        citation_colors = [
            s["color"]
            for s in spans
            if s["color"] != main_color
            and s["text"].strip(" []()").replace(",", "").replace(" ", "").isdigit()
        ]

        boxes = [tuple(line["bbox"]) for line in lines]
        size = max(spans, key=lambda s: len(s["text"]))["size"]
        tops = [box[1] for box in boxes]
        first = max(
            (s for s in lines[0]["spans"] if s.get("origin")),
            key=lambda s: (s["size"], len(s["text"])),
            default=None,
        )
        pitches = sorted(b - a for a, b in zip(tops, tops[1:]) if b - a > size * 0.5)
        return {
            "text": text,
            "lines": boxes,
            "bbox": [
                min(b[0] for b in boxes),
                min(b[1] for b in boxes),
                max(b[2] for b in boxes),
                max(b[3] for b in boxes),
            ],
            "size": size,
            "line_height": min(max(pitches[len(pitches) // 2] / size, 1.0), 1.5)
            if pitches
            else 1.2,
            "color": main_color,
            "citation_color": max(set(citation_colors), key=citation_colors.count)
            if citation_colors
            else None,
            "bold": bold,
            "italic": italic,
            "baseline": first["origin"][1] if first else None,
            "serif": mostly(lambda s: bool(s["flags"] & _SERIF)),
        }

    @staticmethod
    def small_caps(page: pymupdf.Page) -> list[str]:
        """Words set in small capitals: same font and letters, but other glyphs than usual."""
        trace = page.get_texttrace()
        counts: dict[tuple, Counter] = {}
        for span in trace:
            for char in span["chars"]:
                counts.setdefault((span["font"], char[0]), Counter())[char[1]] += 1
        usual = {key: glyphs.most_common(1)[0][0] for key, glyphs in counts.items()}
        words = set()
        for span in trace:
            text = "".join(chr(char[0]) for char in span["chars"])
            for match in re.finditer(r"[A-Za-z][A-Za-z\-]+", text):
                lower = [
                    char
                    for char in span["chars"][match.start() : match.end()]
                    if chr(char[0]).islower()
                ]
                if any(char[1] < 0 for char in lower):  # a ligature such as "ffi"
                    continue
                changed = sum(char[1] != usual[(span["font"], char[0])] for char in lower)
                if changed >= 2 and changed >= 0.8 * len(
                    lower
                ):  # small capitals change every letter
                    words.add(match[0].strip("-"))
        # "Mix" cut off from "Hid-Mix" by a line break must not restyle the word "Mix" elsewhere
        words = {
            w for w in words if not any(w != other and w in other.split("-") for other in words)
        }
        return sorted(words, key=len, reverse=True)
