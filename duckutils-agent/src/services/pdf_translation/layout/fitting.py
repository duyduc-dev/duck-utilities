"""Finds the font size that fits and writes one translation."""

import html
import re

import pymupdf

from src.services.pdf_translation.layout.fonts import Fonts
from src.services.pdf_translation.layout.model import Paragraph


class TextFitter:
    """Finds the font size that fits and writes one translation."""

    @staticmethod
    def insert(
        page: pymupdf.Page,
        block: Paragraph,
        size: float,
        line_height: float,
        scale_low: float,
    ) -> float:
        """Write one translation and return the unused height of its box.

        With scale_low=1 nothing is written, and -1 returned, unless the text fits at `size`.
        """
        face, archive = Fonts.load("serif" if block["serif"] else "sans")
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
        body = re.sub(
            r"[^\s<>]{0,15}(?:[\^_]\{[^{}]{0,12}\})+[^\s<>^_{}]{0,6}",
            lambda m: f'<span style="white-space:nowrap">{m[0]}</span>',
            body,
        )
        body = re.sub(r"\^\{([^{}]*)\}", r"<sup>\1</sup>", body)
        body = re.sub(r"_\{([^{}]*)\}", r"<sub>\1</sub>", body)
        if block["citation_color"] is not None:
            color = f"#{block['citation_color']:06x}"
            body = re.sub(
                r"\[(\d+(?:\s*,\s*\d+)*)\]",
                lambda m: (
                    "["
                    + re.sub(r"\d+", lambda n: f'<span style="color:{color}">{n[0]}</span>', m[1])
                    + "]"
                ),
                body,
            )
        for word in block.get("small_caps", []):
            # capitals at a smaller size: MuPDF's own small-caps would break copy and search
            shrunk = re.sub(
                r"[a-z]+", lambda m: f'<span style="font-size:76%">{m[0].upper()}</span>', word
            )
            body = re.sub(
                rf"(?<![\w-]){re.escape(word)}(?![\w])(?![^<>]*>)", lambda m: shrunk, body
            )
        spare, _ = page.insert_htmlbox(
            pymupdf.Rect(block["room"]),
            f"<p>{body}</p>",
            css=css,
            archive=archive,
            scale_low=scale_low,
        )
        return spare

    @staticmethod
    def fit(scratch: pymupdf.Page, block: Paragraph) -> tuple[float, float]:
        """Font size and line height to use: as close to the original as the room allows.

        A slightly smaller font is preferred to lines pressed together.
        """
        size, spacing = block["size"], block["line_height"]
        middle, tight = min(spacing, 1.1), min(spacing, 1.02)
        attempts = [
            (1.0, spacing),
            (1.0, middle),
            (0.96, middle),
            (1.0, tight),
            (0.96, tight),
            (0.92, middle),
        ]
        attempts += [(factor, 1.0) for factor in (0.92, 0.88, 0.84, 0.8, 0.74, 0.68, 0.62)]
        for factor, line_height in attempts:
            if (
                TextFitter.insert(
                    scratch,
                    block,
                    size * factor,
                    line_height,
                    scale_low=1,
                )
                >= 0
            ):
                return size * factor, line_height
        return size * 0.62, 1.0

    @staticmethod
    def align_baseline(
        block: Paragraph,
        size: float,
        line_height: float,
        rect: pymupdf.Rect,
    ) -> Paragraph:
        """Move the box so the first line sits where the original one did, next to its section number."""
        if block.get("baseline") is None:
            return block
        with pymupdf.open() as trial:
            page = trial.new_page(width=rect.width, height=rect.height)
            TextFitter.insert(page, block, size, line_height, scale_low=0)
            lines = [line for b in page.get_text("dict")["blocks"] for line in b.get("lines", [])]
        if not lines:
            return block
        written = max(lines[0]["spans"], key=lambda s: (s["size"], len(s["text"])))["origin"][1]
        shift = max(-4.0, min(4.0, block["baseline"] - written))
        x0, y0, x1, y1 = block["room"]
        return {
            **block,
            "room": [x0, y0 + shift, x1, y1 + min(shift, 0.0)],
        }

    @staticmethod
    def share_room(scratch: pymupdf.Page, blocks: list[Paragraph]) -> None:
        """Where a translation needs a smaller font and the paragraph below it does not use all of
        its room, move the border between them, so both keep the original size."""
        for block in blocks:
            x0, y0, x1, y1 = block["room"]
            # a one-line heading is better a little smaller than wrapped over a moved paragraph
            if len(block["lines"]) < 2 or TextFitter.fit(scratch, block)[0] >= block["size"]:
                continue
            below = [
                b
                for b in blocks
                if b is not block
                and -2 < b["room"][1] - block["bbox"][3] < block["size"]
                and b["room"][0] < x1
                and b["room"][2] > x0
            ]
            if len(below) != 1:
                continue
            other = below[0]
            ox0, oy0, ox1, oy1 = other["room"]
            spare = TextFitter.insert(
                scratch,
                other,
                other["size"],
                other["line_height"],
                scale_low=1,
            )
            if spare < block["size"]:
                continue
            shift = min(spare, 2 * block["size"] * block["line_height"])
            upper = {
                **block,
                "room": [x0, y0, x1, oy0 + shift - 0.5],
            }
            if TextFitter.fit(scratch, upper)[0] <= TextFitter.fit(scratch, block)[0]:
                continue
            block["room"] = upper["room"]
            other["room"] = [ox0, oy0 + shift, ox1, oy1]
            if other.get("baseline") is not None:
                other["baseline"] += shift

    @staticmethod
    def wrap_upwards(scratch: pymupdf.Page, blocks: list[Paragraph]) -> None:
        """A centered one-line title that would get much smaller takes a second line above instead."""
        for block in blocks:
            if len(block["lines"]) != 1 or block["align"] != "center":
                continue
            size = TextFitter.fit(scratch, block)[0]
            if size >= 0.9 * block["size"]:
                continue
            x0, y0, x1, y1 = block["room"]
            taller = {
                **block,
                "room": [x0, y0 - min(block.get("above", 0), 1.3 * block["size"]), x1, y1],
                "baseline": None,
            }  # the first line no longer sits where the only one did
            if TextFitter.fit(scratch, taller)[0] > size:
                block.update(taller)
