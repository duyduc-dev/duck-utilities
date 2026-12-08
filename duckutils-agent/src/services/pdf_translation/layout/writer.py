"""Writes translations back in the place of the original text."""

import pymupdf

from src.services.pdf_translation.layout.fitting import TextFitter
from src.services.pdf_translation.layout.model import Paragraph
from src.services.pdf_translation.layout.text import SpanText


class PageWriter:
    """Writes translations back in the place of the original text."""

    @staticmethod
    def crowded(blocks: list[Paragraph], min_scale: float = 0.8) -> dict[int, int]:
        """Translations that would be written below `min_scale` of their font size.

        Returns the index of each such block with the number of characters it should fit in.
        """
        copies = {i: dict(b) for i, b in enumerate(blocks) if b.get("translated_text")}
        if not copies:
            return {}
        limits = {}
        with pymupdf.open() as trial:
            scratch = trial.new_page(
                width=max(b["room"][2] for b in copies.values()),
                height=max(b["room"][3] for b in copies.values()),
            )
            TextFitter.wrap_upwards(
                scratch, list(copies.values())
            )  # the same room as write_page gives
            TextFitter.share_room(scratch, list(copies.values()))
            for i, block in copies.items():
                scale = TextFitter.fit(scratch, block)[0] / block["size"]
                if scale < min_scale - 0.001:
                    # the area text needs grows with the square of its size
                    limits[i] = int(
                        len(SpanText.plain(block["translated_text"])) * (scale / min_scale) ** 2
                    )
        return limits

    @staticmethod
    def write_page(page: pymupdf.Page, blocks: list[Paragraph]) -> int:
        """Replace the paragraphs that have a translation. Returns how many needed a smaller font."""
        blocks = [dict(b) for b in blocks if b.get("translated_text")]  # rooms may be adjusted
        if not blocks:
            return 0
        for block in blocks:
            if block.get("scanned"):
                # text that is part of a picture is hidden with the color around it
                for line in block["lines"]:
                    box = pymupdf.Rect(line) + (-1, -1, 1, 1)
                    pixmap = page.get_pixmap(clip=box, colorspace=pymupdf.csRGB, alpha=False)
                    color = pixmap.color_topusage()[1]
                    page.draw_rect(box, color=None, fill=[value / 255 for value in color])
                continue
            for x0, y0, x1, y1 in block["lines"] + block.get("erase", []):
                inset = (y1 - y0) * 0.15  # do not catch characters of the neighboring lines
                page.add_redact_annot(
                    pymupdf.Rect(
                        x0,
                        y0 + inset,
                        x1,
                        y1 - inset,
                    ),
                    fill=False,
                )
        # Remove the old text only: images and line art stay exactly as they are
        page.apply_redactions(
            images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE
        )

        # The one exception: fraction bars and underlines that belonged to the replaced text
        bars = [bar for block in blocks for bar in block.get("bars", [])]
        if bars:
            for x0, y0, x1, y1 in bars:
                page.add_redact_annot(
                    pymupdf.Rect(x0 - 0.8, y0 - 0.8, x1 + 0.8, y1 + 0.8), fill=False
                )
            page.apply_redactions(
                images=pymupdf.PDF_REDACT_IMAGE_NONE,
                graphics=pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED,
                text=pymupdf.PDF_REDACT_TEXT_NONE,
            )

        shrunk = 0
        with pymupdf.open() as trial:
            scratch = trial.new_page(width=page.rect.width, height=page.rect.height)
            TextFitter.wrap_upwards(scratch, blocks)
            TextFitter.share_room(scratch, blocks)
            for block in blocks:
                size, spacing = TextFitter.fit(scratch, block)
                aligned = TextFitter.align_baseline(
                    block,
                    size,
                    spacing,
                    page.rect,
                )
                if aligned is not block:
                    size, spacing = TextFitter.fit(scratch, aligned)
                shrunk += size < block["size"]
                TextFitter.insert(page, aligned, size, spacing, scale_low=0)
        return shrunk
