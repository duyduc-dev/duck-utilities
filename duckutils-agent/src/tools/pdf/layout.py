"""Read translatable paragraphs from a PDF and write translations back in the same place.

Only the paragraph text is replaced. Images, drawings, tables, figure labels, formulas,
references and rotated text are never touched.
"""
import html
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path

import pymupdf

from src.core.logging import get_logger

logger = get_logger(__name__)

_BOLD, _ITALIC, _SERIF = 16, 2, 4
_MATH_FONT = re.compile(r"CMMI|CMSY|CMEX|MSBM|MSAM|Math|Symbol")
_REFERENCE = re.compile(r"^\[\d+\]\s")
_WORD = re.compile(r"[^\W\d_]{2,}")
_EMAIL_OR_URL = re.compile(r"\S+@\S+|https?://\S+|www\.\S+")
_SECTION_NUMBER = re.compile(r"^(\d+(\.\d+)*|[A-Z](\.\d+)*)\.?$")
_LIST_MARKER = re.compile(r"^(\(\d{1,2}\)|\([a-z]\)|•|–\s)")


# ---------------------------------------------------------------- reading

def _text(line) -> str:
    return "".join(span["text"] for span in line["spans"])


def _marked_text(line, style=lambda span: "") -> str:
    """Line text with its marks: ^{..} and _{..} for raised and lowered parts, so 10^{5} is not
    "105", and <b>, <i> around words that differ from the rest of the paragraph."""
    size = max(s["size"] for s in line["spans"])
    full = [s for s in line["spans"] if s["size"] >= 0.9 * size and s.get("origin")]
    baseline = max(full, key=lambda s: len(s["text"]))["origin"][1] if full else None
    parts: list[list] = []  # [style, script, text], equal neighbors are joined
    for span in line["spans"]:
        script = ""
        if baseline is not None and span.get("origin") and span["size"] <= 0.85 * size and span["text"].strip():
            shift = span["origin"][1] - baseline
            script = "^" if shift < -0.15 * size else "_" if shift > 0.08 * size else ""
        key = style(span) if span["text"].strip() else (parts[-1][0] if parts else "")
        if parts and parts[-1][:2] == [key, script]:
            parts[-1][2] += span["text"]
        else:
            parts.append([key, script, span["text"]])

    runs: list[list] = []  # [style, text]
    for key, script, text in parts:
        if script:
            text = f"{script}{{{text.strip()}}}" + (" " if text.endswith(" ") else "")
        if runs and runs[-1][0] == key:
            runs[-1][1] += text
        else:
            runs.append([key, text])

    result = ""
    for key, text in runs:
        word = text.strip()
        if key and len(re.findall(r"\w", word)) >= 2 and re.search(r"[^\W\d_]", word):  # "(P1)" too
            text = text.replace(word, f"<{key}>{word}</{key}>", 1)
        result += text
    return result


def _plain(text: str) -> str:
    return re.sub(r"</?[bi]>|\*\*", "", text).strip()


def _is_bold(span) -> bool:
    return bool(span["flags"] & _BOLD) or bool(re.search(r"Medi|Bold|CMBX", span["font"]))


def _is_italic(span) -> bool:
    return bool(span["flags"] & _ITALIC) or bool(re.search(r"Ital|Obli|CMTI", span["font"]))


def _share_a_row(a, b) -> bool:
    overlap = min(a[3], b[3]) - max(a[1], b[1])
    return overlap > 0.5 * min(a[3] - a[1], b[3] - b[1])


def _is_prose(lines: list) -> bool:
    """Mostly ordinary words, several per row: running text, even if its words are spread out."""
    rows = 1 + sum(not _share_a_row(a["bbox"], b["bbox"]) for a, b in zip(lines, lines[1:]))
    words = " ".join(_text(line) for line in lines).split()
    plain = sum(bool(re.fullmatch(r"[a-z][a-z\-’']*[.,;:)]?", w)) for w in words)
    return len(words) >= 6 * rows and plain > 0.45 * len(words)


def _is_tabular(block) -> bool:
    """Several separate pieces side by side: a table, an author list, a row of labels."""
    lines = block["lines"]
    if _is_prose(lines):
        return False
    side_by_side = sum(
        1 for a, b in zip(lines, lines[1:])
        if _share_a_row(a["bbox"], b["bbox"]) and b["bbox"][0] - a["bbox"][2] > a["spans"][0]["size"]
    )
    return side_by_side >= max(1, len(lines) // 4)


def _union(boxes: list) -> tuple:
    return (min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes))


def _merge_fractions(blocks: list, bars: list) -> list:
    """Turn stacked fractions (H over 4) into "H/4" in the line they belong to.

    A fraction bar is a drawing, so it would otherwise stay and strike through the translation.
    Blocks that use one get "bars" and "erase": what else to remove when they are replaced.
    """
    for bar in bars:
        near = pymupdf.Rect(bar.x0, bar.y0 - 7, bar.x1, bar.y1 + 7)
        touching = [b for b in blocks if pymupdf.Rect(b["bbox"]).intersects(near)]
        spans = [s for b in touching for line in b["lines"] for s in line["spans"] if s["text"].strip()]
        middle = (bar.y0 + bar.y1) / 2

        def part(above: bool) -> list:
            found = []
            for s in spans:
                x0, y0, x1, y1 = s["bbox"]
                offset = (middle - (y0 + y1) / 2) * (1 if above else -1)
                if x0 >= bar.x0 - 1.5 and x1 <= bar.x1 + 1.5 and 0 < offset < 1.2 * s["size"]:
                    found.append(s)
            return sorted(found, key=lambda s: s["bbox"][0])

        top, bottom = part(True), part(False)
        if not top or not bottom:
            continue
        size = top[0]["size"]
        fraction = {
            **top[0],
            "text": "".join(s["text"].strip() for s in top) + "/" + "".join(s["text"].strip() for s in bottom),
            "bbox": (bar.x0, middle - size / 2, bar.x1, middle + size / 2),
            "origin": None,
        }
        spans = [s for s in spans if s not in top and s not in bottom] + [fraction]
        merged = {
            "lines": _rows(spans),
            "bars": [bar] + [x for b in touching for x in b.get("bars", [])],
            "erase": [s["bbox"] for s in top + bottom] + [x for b in touching for x in b.get("erase", [])],
        }
        merged["bbox"] = _union([line["bbox"] for line in merged["lines"]])
        position = blocks.index(touching[0])
        blocks = [b for b in blocks if b not in touching]
        blocks.insert(position, merged)
    return blocks


def _split_headings(blocks: list) -> list:
    """Cut section numbers off their titles: the number stays untouched, the title is translated."""
    result = []
    for block in blocks:
        lines = block["lines"]
        numbers = [
            i for i, (line, title) in enumerate(zip(lines, lines[1:]))
            if _SECTION_NUMBER.match(_text(line).strip()) and _is_bold(line["spans"][0])
            and _is_bold(title["spans"][0]) and _share_a_row(line["bbox"], title["bbox"])
        ]
        if not numbers:
            result.append(block)
            continue
        group: list = []
        titled = False  # whether the group is the title of a numbered section
        for i, line in enumerate(lines + [None]):
            if line is None or i in numbers:
                if group:
                    result.append({**block, "lines": group, "bbox": _union([x["bbox"] for x in group]),
                                   "heading": titled})
                group, titled = [], True
            else:
                group.append(line)
        # kept as blocks of their own so that new text does not grow over them
        result += [{"lines": [lines[i]], "bbox": tuple(lines[i]["bbox"]), "keep": True} for i in numbers]
    return result


def _split_running_header(blocks: list, page_height: float) -> list:
    """A title sharing the top row with the venue or authors is not a table: translate the
    title and leave the short pieces as they are."""
    result = []
    for block in blocks:
        lines = block["lines"]
        # a venue or date has numbers in it; a title is several plain words
        titles = [len(_text(line).split()) >= 6 and not re.search(r"\d", _text(line)) for line in lines]
        if (block["bbox"][3] < 0.1 * page_height and len(lines) > 1 and any(titles)
                and all(_share_a_row(a["bbox"], b["bbox"]) for a, b in zip(lines, lines[1:]))):
            result += [{"lines": [line], "bbox": tuple(line["bbox"]), "keep": not title, "heading": title,
                        "header": title}
                       for line, title in zip(lines, titles)]
        else:
            result.append(block)
    return result


def _main_size(line) -> float:
    return max(line["spans"], key=lambda s: len(s["text"]))["size"]


def _continues(first: dict, second: dict) -> bool:
    """Whether `second` is the next line of the paragraph that `first` ends in the middle of."""
    if first.get("keep") or second.get("keep"):
        return False
    last, following = first["lines"][-1], second["lines"][0]
    size = _main_size(last)
    pitch = following["bbox"][1] - last["bbox"][1]
    right = max(line["bbox"][2] for line in second["lines"])
    return (
        0.6 * size < pitch < 1.4 * size
        and abs(_main_size(following) - size) < 0.4
        and _is_bold(last["spans"][-1]) == _is_bold(following["spans"][0])
        and -12 < following["bbox"][0] - last["bbox"][0] < 20
        and last["bbox"][2] - last["bbox"][0] > 15 * size  # a full line of running text
        and right <= last["bbox"][2] + 3
        and (len(second["lines"]) == 1 or last["bbox"][2] >= right - 3)
        and not _LIST_MARKER.match(_text(following).strip())
    )


def _merge_scripts(blocks: list) -> list:
    """A formula with stacked scripts can cut a line into two blocks: join them again."""
    result: list = []
    for block in blocks:
        if result and not block.get("keep") and not result[-1].get("keep"):
            last, following = result[-1]["lines"][-1], block["lines"][0]
            if (-12 < following["bbox"][0] - last["bbox"][2] < 6
                    and min(last["bbox"][3], following["bbox"][3]) - max(last["bbox"][1], following["bbox"][1]) > 2
                    and _is_prose(result[-1]["lines"] + block["lines"])):
                previous = result.pop()
                block = {
                    "lines": previous["lines"] + block["lines"],
                    "bbox": _union([previous["bbox"], block["bbox"]]),
                    "bars": previous.get("bars", []) + block.get("bars", []),
                    "erase": previous.get("erase", []) + block.get("erase", []),
                }
        result.append(block)
    return result


def _merge_wrapped(blocks: list) -> list:
    """Some PDFs make one block per line (list items): join them back into paragraphs."""
    result: list = []
    for block in blocks:
        if result and _continues(result[-1], block):
            previous = result.pop()
            block = {
                "lines": previous["lines"] + block["lines"],
                "bbox": _union([previous["bbox"], block["bbox"]]),
                "bars": previous.get("bars", []) + block.get("bars", []),
                "erase": previous.get("erase", []) + block.get("erase", []),
            }
        result.append(block)
    return result


def _rows(spans: list) -> list:
    """Group spans into visual lines, ordered left to right."""
    main = max(s["size"] for s in spans)
    center = lambda s: (s["bbox"][1] + s["bbox"][3]) / 2
    anchors: list[float] = []
    for s in sorted((s for s in spans if s["size"] >= 0.85 * main), key=center):
        if not anchors or center(s) - anchors[-1] > 0.55 * main:
            anchors.append(center(s))
    rows: list[list] = [[] for _ in anchors]
    full: list[list] = [[] for _ in anchors]
    small = []
    for s in spans:
        if s["size"] >= 0.85 * main and s["text"].strip():
            full[min(range(len(anchors)), key=lambda i: abs(anchors[i] - center(s)))].append(s)
        else:
            small.append(s)
    for i, group in enumerate(full):
        rows[i] += group
    for s in small:
        near = [i for i in range(len(anchors)) if abs(anchors[i] - center(s)) < main]
        if near:
            row = min(near, key=lambda i: min([abs(s["bbox"][0] - f["bbox"][2]) for f in full[i]] or [1e9]))
        else:
            row = min(range(len(anchors)), key=lambda i: abs(anchors[i] - center(s)))
        rows[row].append(s)

    lines = []
    for anchor, row in zip(anchors, rows):
        if not row:
            continue
        row.sort(key=lambda s: s["bbox"][0])
        ordered: list = []
        cluster: list = []
        for s in row + [None]:
            if s is not None and s["size"] < 0.85 * main:
                cluster.append(s)
                continue
            # stacked scripts: the whole subscript first, then the whole superscript
            ordered += sorted(cluster, key=lambda x: (center(x) < anchor, x["bbox"][0]))
            cluster = []
            if s is not None:
                ordered.append(s)
        row = ordered
        spaced = [row[0]]
        for previous, s in zip(row, row[1:]):
            gap = s["bbox"][0] - previous["bbox"][2]
            if gap > 0.15 * s["size"] and not previous["text"].endswith(" "):
                s = {**s, "text": " " + s["text"].lstrip()}
            spaced.append(s)
        full_size = [s["bbox"] for s in row if s["size"] >= 0.85 * main] or [s["bbox"] for s in row]
        left, _, right, _ = _union([s["bbox"] for s in row])
        _, top, _, bottom = _union(full_size)
        lines.append({"spans": spaced, "bbox": (left, top, right, bottom), "dir": (1.0, 0.0)})
    return lines


def drop_references(pages: list[dict]) -> None:
    """Leave the reference list as it is: only its heading is translated.

    The list ends at the next heading as large as its own (an appendix, whatever its name).
    """
    heading_size = None
    for page in pages:
        kept = []
        for block in page["text_blocks"]:
            title = _plain(block["text"]).lower()
            if title in ("references", "bibliography"):
                heading_size = block["size"]
                kept.append(block)
                continue
            if heading_size and block["bold"] and block["size"] >= heading_size - 0.5:
                heading_size = None
            if heading_size is None:
                kept.append(block)
        page["text_blocks"] = kept


def keep_authors(pages: list[dict]) -> None:
    """Names and addresses between the title and the abstract stay as they are."""
    if not pages:
        return
    blocks = pages[0]["text_blocks"]
    abstract = next((b for b in blocks if _plain(b["text"]).lower() == "abstract"), None)
    if not abstract:
        return
    above = [b for b in blocks if b["bbox"][3] <= abstract["bbox"][1]]
    if above:
        title = max(above, key=lambda b: b["size"])
        pages[0]["text_blocks"] = [
            b for b in blocks if b is title or b["bbox"][1] >= abstract["bbox"][1] - 2
        ]


def _paragraphs(lines: list) -> list[list]:
    """Split a block where a line is indented, which starts a new paragraph."""
    if any(_LIST_MARKER.match(_text(line).strip()) for line in lines):
        groups = [[lines[0]]]  # one paragraph per item, whatever its indent
        for line in lines[1:]:
            if _LIST_MARKER.match(_text(line).strip()):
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
        if 6 < indent < 30 and not _share_a_row(previous["bbox"], line["bbox"]):
            groups.append([])
        groups[-1].append(line)
    return groups


def _join(lines: list, style=lambda span: "") -> str:
    """Join wrapped lines into one string, undoing hyphenation."""
    text = ""
    for line in lines:
        part = _marked_text(line, style).strip()
        hyphen = re.search(r"-(</[bi]>)?$", text)
        if hyphen and re.sub(r"^<[bi]>", "", part)[:1].islower():
            text = text[: hyphen.start()] + (hyphen[1] or "") + part
        elif hyphen and text[: hyphen.start()][-1:].isalnum():  # a name such as FT-Transformer
            text += part
        elif text.endswith(":") and part.startswith("//"):
            text += part
        elif part.startswith(("^{", "_{")):  # a script stored apart from its symbol
            text += part
        else:
            text = f"{text} {part}".strip()
    text = re.sub(r"</([bi])>(\s*)<\1>", r"\2", text)  # one run over several lines
    for mark in ("^", "_"):  # one script cut into pieces
        pieces = re.compile(re.escape(mark) + r"\{([^{}]*)\}\s*" + re.escape(mark) + r"\{")
        while pieces.search(text):
            text = pieces.sub(lambda m: f"{m.re.pattern[1]}{{{m[1]}", text)
    text = re.sub(r"(\^\{[^{}]*\})\s*(_\{[^{}]*\})", r"\2\1", text)  # z_{1}^{(0)}
    return " ".join(text.split())


def _paragraph(lines: list) -> dict | None:
    spans = [span for line in lines for span in line["spans"] if span["text"].strip()]
    text = _join(lines)  # without marks, to decide whether to translate it at all
    total = sum(len(span["text"]) for span in spans)
    if not total or _REFERENCE.match(text) or not _WORD.search(_EMAIL_OR_URL.sub("", text)):
        return None
    if sum(len(s["text"]) for s in spans if _MATH_FONT.search(s["font"])) > total / 3:
        return None

    def mostly(test) -> bool:
        return sum(len(s["text"]) for s in spans if test(s)) > total / 2

    bold, italic = mostly(_is_bold), mostly(_is_italic)

    def style(span) -> str:
        if _MATH_FONT.search(span["font"]):
            return ""
        if not bold and _is_bold(span):
            return "b"
        return "i" if not italic and _is_italic(span) else ""

    text = _join(lines, style)

    main_color = max(spans, key=lambda s: len(s["text"]))["color"]
    citation_colors = [s["color"] for s in spans
                       if s["color"] != main_color and s["text"].strip(" []()").replace(",", "").replace(" ", "").isdigit()]
    boxes = [tuple(line["bbox"]) for line in lines]
    size = max(spans, key=lambda s: len(s["text"]))["size"]
    tops = [box[1] for box in boxes]
    first = max((s for s in lines[0]["spans"] if s.get("origin")), key=lambda s: (s["size"], len(s["text"])),
                default=None)
    pitches = sorted(b - a for a, b in zip(tops, tops[1:]) if b - a > size * 0.5)
    return {
        "text": text,
        "lines": boxes,
        "bbox": [min(b[0] for b in boxes), min(b[1] for b in boxes),
                 max(b[2] for b in boxes), max(b[3] for b in boxes)],
        "size": size,
        "line_height": min(max(pitches[len(pitches) // 2] / size, 1.0), 1.5) if pitches else 1.2,
        "color": main_color,
        "citation_color": max(set(citation_colors), key=citation_colors.count) if citation_colors else None,
        "bold": bold,
        "italic": italic,
        "baseline": first["origin"][1] if first else None,
        "serif": mostly(lambda s: bool(s["flags"] & _SERIF)),
    }


def _small_caps(page: pymupdf.Page) -> list[str]:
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
            lower = [char for char in span["chars"][match.start():match.end()] if chr(char[0]).islower()]
            if any(char[1] < 0 for char in lower):  # a ligature such as "ffi"
                continue
            changed = sum(char[1] != usual[(span["font"], char[0])] for char in lower)
            if changed >= 2 and changed >= 0.8 * len(lower):  # small capitals change every letter
                words.add(match[0].strip("-"))
    # "Mix" cut off from "Hid-Mix" by a line break must not restyle the word "Mix" elsewhere
    words = {w for w in words if not any(w != other and w in other.split("-") for other in words)}
    return sorted(words, key=len, reverse=True)


def extract_page(page: pymupdf.Page) -> dict:
    """Paragraphs to translate, plus the areas new text must not grow into."""
    blocks = [b for b in page.get_text("dict", flags=pymupdf.TEXTFLAGS_TEXT)["blocks"] if b.get("lines")]
    figures = [r for r in page.cluster_drawings() if r.height > 40 and r.width > 40]
    figures += [pymupdf.Rect(i["bbox"]) for i in page.get_image_info()]
    bars = [d["rect"] for d in page.get_drawings()
            if d["rect"].height < 1.5 and 2 < d["rect"].width < 30
            and not any(d["rect"].tl in figure for figure in figures)]
    blocks = _merge_fractions(blocks, bars)
    blocks = _split_running_header(blocks, page.rect.height)
    blocks = _merge_scripts(_split_headings(blocks))
    # Running text split into pieces (subscripts, wide gaps) is put back into visual lines
    for i, block in enumerate(blocks):
        lines = block["lines"]
        if (not block.get("keep") and _is_prose(lines) and all(line["dir"] == (1.0, 0.0) for line in lines)
                and any(_share_a_row(a["bbox"], b["bbox"]) for a, b in zip(lines, lines[1:]))):
            spans = [s for line in lines for s in line["spans"] if s["text"]]
            small = [s["bbox"] for s in spans
                     if s["text"].strip() and s["size"] < 0.85 * max(x["size"] for x in spans)]
            blocks[i] = {**block, "lines": _rows(spans), "erase": block.get("erase", []) + small}
    blocks = _merge_wrapped(blocks)
    tables = [b for b in blocks if not b.get("keep") and _is_tabular(b)]
    # Underlines of replaced words would end up under other words
    underlines = [d["rect"] for d in page.get_drawings()
                  if d["rect"].height < 1.5 and 8 < d["rect"].width < 100]

    small_caps = _small_caps(page)
    paragraphs = []
    for block in blocks:
        box = pymupdf.Rect(block["bbox"])
        center = (box.tl + box.br) / 2
        if (
            block in tables
            or block.get("keep")
            or any(line["dir"] != (1.0, 0.0) for line in block["lines"])
            or any(center in figure for figure in figures)
            # a lone label on the same row as a table header belongs to the table
            or (len(block["lines"]) == 1 and not block.get("heading") and any(
                _share_a_row(block["bbox"], line["bbox"]) and box.width < 120
                for table in tables for line in table["lines"][:8]))
        ):
            continue
        # A block with fractions stays whole, so its extra marks are removed exactly once
        groups = [block["lines"]] if block.get("bars") else _paragraphs(block["lines"])
        for paragraph in filter(None, map(_paragraph, groups)):
            paragraph["bars"] = [tuple(bar) for bar in block.get("bars", [])] + [
                tuple(u) for u in underlines
                if any(u.x0 >= x0 - 1 and u.x1 <= x1 + 1 and y0 + 0.6 * (y1 - y0) < u.y0 < y1 + 2
                       for x0, y0, x1, y1 in paragraph["lines"])
            ]
            paragraph["erase"] = [tuple(box) for box in block.get("erase", [])]
            paragraph["small_caps"] = [w for w in small_caps if w in paragraph["text"]]
            paragraph["header"] = block.get("header", False)
            paragraphs.append(paragraph)

    rules = [tuple(d["rect"]) for d in page.get_drawings() if d["rect"].height < 1.5 and d["rect"].width >= 20]
    obstacles = ([tuple(b["bbox"]) for b in blocks] + [tuple(f) for f in figures]
                 + [tuple(p["bbox"]) for p in paragraphs] + rules)
    _set_alignment(paragraphs, page.rect)
    _set_room(paragraphs, obstacles, page.rect)
    return {"text_blocks": paragraphs}


def _set_alignment(paragraphs: list[dict], page_rect) -> None:
    if not paragraphs:
        return
    text_center = (min(p["bbox"][0] for p in paragraphs) + max(p["bbox"][2] for p in paragraphs)) / 2
    for p in paragraphs:
        x0, _, x1, _ = p["bbox"]
        lines = p["lines"]
        p["indent"] = 0.0
        columns = [q["bbox"] for q in paragraphs
                   if len(q["lines"]) > 2 and q["bbox"][0] <= x0 + 1 and q["bbox"][2] >= x1 - 1]
        column = min(columns, key=lambda b: b[2] - b[0], default=None)
        p["column"] = (column[0], column[2]) if column else (x0, x1)
        if len(lines) > 1:
            left = min(b[0] for b in lines[1:])
            full = [b for b in lines[:-1] if abs(b[2] - x1) < 2]
            if len(full) >= 0.8 * (len(lines) - 1):
                p["align"], p["indent"] = "justify", max(lines[0][0] - left, 0.0)
            else:
                centers = [(b[0] + b[2]) / 2 for b in lines]
                p["align"] = "center" if max(centers) - min(centers) < 3 else "left"
        else:
            center = (x0 + x1) / 2
            centered = abs(center - text_center) < 6 or any(
                abs(center - (q["bbox"][0] + q["bbox"][2]) / 2) < 3 and q["bbox"][2] - q["bbox"][0] > 1.5 * (x1 - x0)
                for q in paragraphs)
            p["align"] = "center" if centered and not p.get("header") else "left"
        if p["align"] == "justify" and any(len(word) >= 28 for word in p["text"].split()):
            p["align"] = "left"  # justified, such a word leaves very wide gaps
        if p["bold"] and len(lines) <= 2 and p["align"] == "justify":  # a wrapped heading
            p["align"], p["indent"] = "left", 0.0


def _set_room(paragraphs: list[dict], obstacles: list[tuple], page_rect) -> None:
    """The box the translation may use: the original one, plus empty space around it."""
    for p in paragraphs:
        x0, y0, x1, y1 = p["bbox"]
        others = [o for o in obstacles
                  if not (o[0] <= x0 + 1 and o[1] <= y0 + 1 and o[2] >= x1 - 1 and o[3] >= y1 - 1)]
        if len(p["lines"]) == 1:  # a heading or label may use the rest of its row
            left_limit, right_limit = p["column"]
            if p["align"] == "center":  # grow equally on both sides, up to what is next to it
                side = [o for o in others if _share_a_row(o, p["bbox"])]
                left_gap = min([x0 - 40] + [x0 - o[2] - 4 for o in side if o[2] <= x0])
                right_gap = min([page_rect.width - 40 - x1] + [o[0] - x1 - 4 for o in side if o[0] >= x1])
                grow = max(min(left_gap, right_gap, 60), 0)
                x0, x1 = x0 - grow, x1 + grow
            else:
                limit = right_limit if right_limit > x1 - 4 else x1 + 80
                if p.get("header"):  # one line on an otherwise empty row: use what is free
                    limit = page_rect.width
                limit = min([limit, page_rect.width - 30] + [o[0] - 4 for o in others
                             if o[0] >= x1 and _share_a_row(o, p["bbox"])])
                x1 = max(x1, limit)
        below = [o[1] for o in others if o[1] >= y1 - 1 and o[0] < x1 and o[2] > x0]
        bottom = min(below + [page_rect.height - 20]) - 1
        p["room"] = [x0, y0 - 0.5, x1, max(y1, min(bottom, y1 + 2 * p["size"] + 0.15 * (y1 - y0))) + 0.5]


# ---------------------------------------------------------------- writing

# (folder, file names for regular, bold, italic, bold italic). First complete family wins.
_FAMILIES = {
    "serif": [
        ("/usr/share/fonts/truetype/liberation2", "LiberationSerif-{}.ttf", ("Regular", "Bold", "Italic", "BoldItalic")),
        ("/mnt/c/Windows/Fonts", "{}.ttf", ("times", "timesbd", "timesi", "timesbi")),
        ("C:/Windows/Fonts", "{}.ttf", ("times", "timesbd", "timesi", "timesbi")),
        ("/usr/share/fonts/truetype/dejavu", "DejaVuSerif{}.ttf", ("", "-Bold", "-Italic", "-BoldItalic")),
    ],
    "sans": [
        ("/usr/share/fonts/truetype/liberation2", "LiberationSans-{}.ttf", ("Regular", "Bold", "Italic", "BoldItalic")),
        ("/mnt/c/Windows/Fonts", "{}.ttf", ("arial", "arialbd", "ariali", "arialbi")),
        ("C:/Windows/Fonts", "{}.ttf", ("arial", "arialbd", "ariali", "arialbi")),
        ("/usr/share/fonts/truetype/dejavu", "DejaVuSans{}.ttf", ("", "-Bold", "-Oblique", "-BoldOblique")),
    ],
}


@lru_cache
def _font(kind: str) -> tuple[str, pymupdf.Archive | None]:
    """CSS and font files for "serif" or "sans". Falls back to MuPDF's own fonts."""
    for folder, pattern, names in _FAMILIES[kind]:
        files = [pattern.format(name) for name in names]
        present = [f for f in files if (Path(folder) / f).is_file()]
        if not present or files[0] not in present:
            continue
        css = "".join(
            f"@font-face {{font-family: doc; src: url({file if file in present else files[0]});"
            f" font-weight: {weight}; font-style: {style};}}"
            for file, weight, style in zip(files, ("normal", "bold", "normal", "bold"),
                                           ("normal", "normal", "italic", "italic"))
        )
        archive = pymupdf.Archive()
        for file in present:
            archive.add((Path(folder) / file).read_bytes(), file)
        return css, archive
    logger.warning("pdf_font_missing", kind=kind)
    return "", None


def _insert(page: pymupdf.Page, block: dict, size: float, line_height: float, scale_low: float) -> float:
    """Write one translation and return the unused height of its box.

    With scale_low=1 nothing is written, and -1 returned, unless the text fits at `size`.
    """
    face, archive = _font("serif" if block["serif"] else "sans")
    css = face + (
        "body {margin: 0; padding: 0;}"
        f"p {{margin: 0; font-family: {'doc' if face else 'serif'}; font-size: {size:.2f}px; line-height: {line_height:.2f};"
        f" color: #{block['color']:06x}; text-align: {block['align']}; text-indent: {block['indent']:.1f}px;"
        f" font-weight: {'bold' if block['bold'] else 'normal'};"
        f" font-style: {'italic' if block['italic'] else 'normal'};}}"
    )
    body = html.escape(block["translated_text"], quote=False)
    body = re.sub(r"&lt;(/?[bi])&gt;", r"<\1>", body)
    body = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", body)
    body = re.sub(r"(\})\s+(?=[\^_]\{)", r"\1", body)
    # a symbol and its scripts must not be split over two lines
    body = re.sub(r"[^\s<>]{0,15}(?:[\^_]\{[^{}]{0,12}\})+[^\s<>^_{}]{0,6}",
                  lambda m: f'<span style="white-space:nowrap">{m[0]}</span>', body)
    body = re.sub(r"\^\{([^{}]*)\}", r"<sup>\1</sup>", body)
    body = re.sub(r"_\{([^{}]*)\}", r"<sub>\1</sub>", body)
    if block["citation_color"] is not None:
        color = f"#{block['citation_color']:06x}"
        body = re.sub(r"\[(\d+(?:\s*,\s*\d+)*)\]",
                      lambda m: "[" + re.sub(r"\d+", lambda n: f'<span style="color:{color}">{n[0]}</span>', m[1]) + "]",
                      body)
    for word in block.get("small_caps", []):
        # capitals at a smaller size: MuPDF's own small-caps would break copy and search
        shrunk = re.sub(r"[a-z]+", lambda m: f'<span style="font-size:76%">{m[0].upper()}</span>', word)
        body = re.sub(rf"(?<![\w-]){re.escape(word)}(?![\w])(?![^<>]*>)", lambda m: shrunk, body)
    spare, _ = page.insert_htmlbox(
        pymupdf.Rect(block["room"]), f"<p>{body}</p>", css=css, archive=archive, scale_low=scale_low
    )
    return spare


def _fit(scratch: pymupdf.Page, block: dict) -> tuple[float, float]:
    """Font size and line height to use: as close to the original as the room allows.

    A slightly smaller font is preferred to lines pressed together.
    """
    size, spacing = block["size"], block["line_height"]
    middle, tight = min(spacing, 1.1), min(spacing, 1.02)
    attempts = [(1.0, spacing), (1.0, middle), (0.96, middle), (1.0, tight), (0.96, tight), (0.92, middle)]
    attempts += [(factor, 1.0) for factor in (0.92, 0.88, 0.84, 0.8, 0.74, 0.68, 0.62)]
    for factor, line_height in attempts:
        if _insert(scratch, block, size * factor, line_height, scale_low=1) >= 0:
            return size * factor, line_height
    return size * 0.62, 1.0


def _align_baseline(block: dict, size: float, line_height: float, rect: pymupdf.Rect) -> dict:
    """Move the box so the first line sits where the original one did, next to its section number."""
    if block.get("baseline") is None:
        return block
    with pymupdf.open() as trial:
        page = trial.new_page(width=rect.width, height=rect.height)
        _insert(page, block, size, line_height, scale_low=0)
        lines = [line for b in page.get_text("dict")["blocks"] for line in b.get("lines", [])]
    if not lines:
        return block
    written = max(lines[0]["spans"], key=lambda s: (s["size"], len(s["text"])))["origin"][1]
    shift = max(-4.0, min(4.0, block["baseline"] - written))
    x0, y0, x1, y1 = block["room"]
    return {**block, "room": [x0, y0 + shift, x1, y1 + min(shift, 0.0)]}


def _share_room(scratch: pymupdf.Page, blocks: list[dict]) -> None:
    """Where a translation needs a smaller font and the paragraph below it does not use all of
    its room, move the border between them, so both keep the original size."""
    for block in blocks:
        x0, y0, x1, y1 = block["room"]
        # a one-line heading is better a little smaller than wrapped over a moved paragraph
        if len(block["lines"]) < 2 or _fit(scratch, block)[0] >= block["size"]:
            continue
        below = [b for b in blocks if b is not block and -2 < b["room"][1] - block["bbox"][3] < block["size"]
                 and b["room"][0] < x1 and b["room"][2] > x0]
        if len(below) != 1:
            continue
        other = below[0]
        ox0, oy0, ox1, oy1 = other["room"]
        spare = _insert(scratch, other, other["size"], other["line_height"], scale_low=1)
        if spare < block["size"]:
            continue
        shift = min(spare, 2 * block["size"] * block["line_height"])
        upper = {**block, "room": [x0, y0, x1, oy0 + shift - 0.5]}
        if _fit(scratch, upper)[0] <= _fit(scratch, block)[0]:
            continue
        block["room"] = upper["room"]
        other["room"] = [ox0, oy0 + shift, ox1, oy1]
        if other.get("baseline") is not None:
            other["baseline"] += shift


def write_page(page: pymupdf.Page, blocks: list[dict]) -> int:
    """Replace the paragraphs that have a translation. Returns how many needed a smaller font."""
    blocks = [dict(b) for b in blocks if b.get("translated_text")]  # rooms may be adjusted
    if not blocks:
        return 0
    for block in blocks:
        for x0, y0, x1, y1 in block["lines"] + block.get("erase", []):
            inset = (y1 - y0) * 0.15  # do not catch characters of the neighboring lines
            page.add_redact_annot(pymupdf.Rect(x0, y0 + inset, x1, y1 - inset), fill=False)
    # Remove the old text only: images and line art stay exactly as they are
    page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)

    # The one exception: fraction bars and underlines that belonged to the replaced text
    bars = [bar for block in blocks for bar in block.get("bars", [])]
    if bars:
        for x0, y0, x1, y1 in bars:
            page.add_redact_annot(pymupdf.Rect(x0 - 0.8, y0 - 0.8, x1 + 0.8, y1 + 0.8), fill=False)
        page.apply_redactions(
            images=pymupdf.PDF_REDACT_IMAGE_NONE,
            graphics=pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED,
            text=pymupdf.PDF_REDACT_TEXT_NONE,
        )

    shrunk = 0
    with pymupdf.open() as trial:
        scratch = trial.new_page(width=page.rect.width, height=page.rect.height)
        _share_room(scratch, blocks)
        for block in blocks:
            size, spacing = _fit(scratch, block)
            aligned = _align_baseline(block, size, spacing, page.rect)
            if aligned is not block:
                size, spacing = _fit(scratch, aligned)
            shrunk += size < block["size"]
            _insert(page, aligned, size, spacing, scale_low=0)
    return shrunk
