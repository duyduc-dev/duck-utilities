"""Reads the paragraphs of a page."""

import pymupdf

from src.services.pdf_translation.layout.merging import BlockMerger
from src.services.pdf_translation.layout.model import Page
from src.services.pdf_translation.layout.paragraphs import ParagraphBuilder
from src.services.pdf_translation.layout.placement import Placement
from src.services.pdf_translation.layout.shapes import BlockShape
from src.services.pdf_translation.layout.text import SpanText


class PageReader:
    """Reads the paragraphs of a page."""

    @staticmethod
    def extract_page(page: pymupdf.Page, protected: list = ()) -> Page:
        """Paragraphs to translate, plus the areas new text must not grow into."""
        blocks = [
            b
            for b in page.get_text("dict", flags=pymupdf.TEXTFLAGS_TEXT)["blocks"]
            if b.get("lines")
        ]
        # a box as large as the page is its background (Canva paints one), not a figure
        foreground = [
            d
            for d in page.get_drawings()
            if d["rect"].width < 0.95 * page.rect.width
            or d["rect"].height < 0.95 * page.rect.height
        ]

        # drawings, images and fraction bars
        figures = [
            r for r in page.cluster_drawings(drawings=foreground) if r.height > 40 and r.width > 40
        ]
        figures += [pymupdf.Rect(i["bbox"]) for i in page.get_image_info()]
        bars = [
            d["rect"]
            for d in page.get_drawings()
            if d["rect"].height < 1.5
            and 2 < d["rect"].width < 30
            and not any(d["rect"].tl in figure for figure in figures)
        ]

        # make each block read as one piece
        blocks = BlockMerger.merge_fractions(blocks, bars)
        blocks = BlockMerger.split_running_header(blocks, page.rect.height)
        blocks = BlockMerger.merge_scripts(BlockMerger.split_headings(blocks))

        # Running text split into pieces (subscripts, wide gaps) is put back into visual lines
        for i, block in enumerate(blocks):
            lines = block["lines"]
            if (
                not block.get("keep")
                and BlockShape.is_prose(lines)
                and all(line["dir"] == (1.0, 0.0) for line in lines)
                and any(
                    BlockShape.share_a_row(a["bbox"], b["bbox"]) for a, b in zip(lines, lines[1:])
                )
            ):
                spans = [s for line in lines for s in line["spans"] if s["text"]]
                small = [
                    s["bbox"]
                    for s in spans
                    if s["text"].strip() and s["size"] < 0.85 * max(x["size"] for x in spans)
                ]
                blocks[i] = {
                    **block,
                    "lines": BlockShape.rows(spans),
                    "erase": block.get("erase", []) + small,
                }
        blocks = BlockMerger.merge_wrapped(blocks)

        tables = [b for b in blocks if not b.get("keep") and BlockShape.is_tabular(b)]
        # Underlines of replaced words would end up under other words
        underlines = [
            d["rect"]
            for d in page.get_drawings()
            if d["rect"].height < 1.5 and 8 < d["rect"].width < 100
        ]

        small_caps = ParagraphBuilder.small_caps(page)
        # list bullets that are drawn instead of typed: small shapes as wide as they are high
        bullets = [
            d["rect"]
            for d in page.get_drawings()
            if 2 < d["rect"].width < 8 and abs(d["rect"].width - d["rect"].height) < 1
        ]

        paragraphs = []
        for block in blocks:
            # tables, figure text, rotated text and protected areas stay as they are
            box = pymupdf.Rect(block["bbox"])
            center = (box.tl + box.br) / 2
            if (
                block in tables
                or block.get("keep")
                or any(line["dir"] != (1.0, 0.0) for line in block["lines"])
                or any(center in figure for figure in figures)
                or BlockShape.covered(block["bbox"], protected)
                # a lone label on the same row as a table header belongs to the table
                or (
                    len(block["lines"]) == 1
                    and not block.get("heading")
                    and any(
                        BlockShape.share_a_row(block["bbox"], line["bbox"]) and box.width < 120
                        for table in tables
                        for line in table["lines"][:8]
                    )
                )
            ):
                continue

            # each drawn bullet starts an item; a line further left than the item ends it
            runs: list[list] = []
            item_left = None
            for line in block["lines"]:
                x0, y0, _, y1 = line["bbox"]
                has_bullet = any(
                    0 <= x0 - bullet.x1 < 20 and y0 < (bullet.y0 + bullet.y1) / 2 < y1
                    for bullet in bullets
                )
                item_ended = item_left is not None and x0 < item_left - 3
                if has_bullet:
                    item_left = x0
                elif item_ended:
                    item_left = None
                if has_bullet or item_ended or not runs:
                    runs.append([])
                runs[-1].append(line)

            # A block with fractions stays whole, so its extra marks are removed exactly once
            groups = (
                [block["lines"]]
                if block.get("bars")
                else [group for run in runs for group in ParagraphBuilder.split(run)]
            )
            for paragraph in filter(None, map(ParagraphBuilder.build, groups)):
                paragraph["bars"] = [tuple(bar) for bar in block.get("bars", [])] + [
                    tuple(u)
                    for u in underlines
                    if any(
                        u.x0 >= x0 - 1 and u.x1 <= x1 + 1 and y0 + 0.6 * (y1 - y0) < u.y0 < y1 + 2
                        for x0, y0, x1, y1 in paragraph["lines"]
                    )
                ]
                paragraph["erase"] = [tuple(box) for box in block.get("erase", [])]
                paragraph["small_caps"] = [w for w in small_caps if w in paragraph["text"]]
                paragraph["header"] = block.get("header", False)
                paragraphs.append(paragraph)

        # what the translations must not grow into
        rules = [
            tuple(d["rect"])
            for d in page.get_drawings()
            if d["rect"].height < 1.5 and d["rect"].width >= 20
        ]
        obstacles = (
            [tuple(b["bbox"]) for b in blocks]
            + [tuple(f) for f in figures]
            + [tuple(p["bbox"]) for p in paragraphs]
            + rules
        )

        Placement.set_alignment(paragraphs, page.rect)
        Placement.set_room(paragraphs, obstacles, page.rect)
        return {"text_blocks": paragraphs}

    @staticmethod
    def keep_authors(pages: list[Page]) -> None:
        """Names and addresses between the title and the abstract stay as they are."""
        if not pages:
            return
        blocks = pages[0]["text_blocks"]
        abstract = next(
            (b for b in blocks if SpanText.plain(b["text"]).lower() == "abstract"), None
        )
        if not abstract:
            return
        above = [b for b in blocks if b["bbox"][3] <= abstract["bbox"][1]]
        if above:
            title = max(above, key=lambda b: b["size"])
            pages[0]["text_blocks"] = [
                b for b in blocks if b is title or b["bbox"][1] >= abstract["bbox"][1] - 2
            ]

    @staticmethod
    def drop_references(pages: list[Page]) -> None:
        """Leave the reference list as it is: only its heading is translated.

        The list ends at the next heading as large as its own (an appendix, whatever its name).
        """
        heading_size = None
        for page in pages:
            kept = []
            for block in page["text_blocks"]:
                title = SpanText.plain(block["text"]).lower()
                if title in ("references", "bibliography"):
                    heading_size = block["size"]
                    kept.append(block)
                    continue
                if heading_size and block["bold"] and block["size"] >= heading_size - 0.5:
                    heading_size = None
                if heading_size is None:
                    kept.append(block)
            page["text_blocks"] = kept
