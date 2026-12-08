"""Decides how a translation is aligned and how much room it has."""

from src.services.pdf_translation.layout.model import Paragraph
from src.services.pdf_translation.layout.shapes import BlockShape


class Placement:
    """Decides how a translation is aligned and how much room it has."""

    @staticmethod
    def set_alignment(paragraphs: list[Paragraph], page_rect) -> None:
        if not paragraphs:
            return
        text_center = (
            min(p["bbox"][0] for p in paragraphs) + max(p["bbox"][2] for p in paragraphs)
        ) / 2
        for p in paragraphs:
            x0, _, x1, _ = p["bbox"]
            lines = p["lines"]
            p["indent"] = 0.0

            # the width of the narrowest running text around it
            columns = [
                q["bbox"]
                for q in paragraphs
                if len(q["lines"]) > 2 and q["bbox"][0] <= x0 + 1 and q["bbox"][2] >= x1 - 1
            ]
            column = min(columns, key=lambda b: b[2] - b[0], default=None)
            p["column"] = (column[0], column[2]) if column else (x0, x1)
            p["alone"] = column is None  # no running text around to give its width

            if len(lines) > 1:  # several lines: justified, centered or left
                left = min(b[0] for b in lines[1:])
                full = [b for b in lines[:-1] if abs(b[2] - x1) < 2]
                if len(full) >= 0.8 * (len(lines) - 1):
                    p["align"], p["indent"] = "justify", max(lines[0][0] - left, 0.0)
                else:
                    centers = [(b[0] + b[2]) / 2 for b in lines]
                    p["align"] = "center" if max(centers) - min(centers) < 3 else "left"
            else:  # one line: centered or left
                center = (x0 + x1) / 2
                centered = abs(center - text_center) < 6 or any(
                    abs(center - (q["bbox"][0] + q["bbox"][2]) / 2) < 3
                    and q["bbox"][2] - q["bbox"][0] > 1.5 * (x1 - x0)
                    for q in paragraphs
                )
                p["align"] = "center" if centered and not p.get("header") else "left"

            # exceptions to justified text
            if p["align"] == "justify" and any(len(word) >= 28 for word in p["text"].split()):
                p["align"] = "left"  # justified, such a word leaves very wide gaps
            if p["bold"] and len(lines) <= 2 and p["align"] == "justify":  # a wrapped heading
                p["align"], p["indent"] = "left", 0.0

    @staticmethod
    def set_room(paragraphs: list[Paragraph], obstacles: list[tuple], page_rect) -> None:
        """The box the translation may use: the original one, plus empty space around it."""
        for p in paragraphs:
            x0, y0, x1, y1 = p["bbox"]
            others = [
                o
                for o in obstacles
                if not (o[0] <= x0 + 1 and o[1] <= y0 + 1 and o[2] >= x1 - 1 and o[3] >= y1 - 1)
            ]
            if len(p["lines"]) == 1:  # a heading or label may use the rest of its row
                left_limit, right_limit = p["column"]
                if p["align"] == "center":  # grow equally on both sides, up to what is next to it
                    side = [o for o in others if BlockShape.share_a_row(o, p["bbox"])]
                    left_gap = min([x0 - 40] + [x0 - o[2] - 4 for o in side if o[2] <= x0])
                    right_gap = min(
                        [page_rect.width - 40 - x1] + [o[0] - x1 - 4 for o in side if o[0] >= x1]
                    )
                    grow = max(min(left_gap, right_gap, 60), 0)

                    x0, x1 = x0 - grow, x1 + grow
                else:
                    limit = right_limit if right_limit > x1 - 4 else x1 + 80
                    if p["alone"] and p["bold"]:  # such as "References" above its list
                        middle = page_rect.width / 2  # stay in the left column of a two-column page
                        limit = min(x1 + 80, middle - 6) if x1 < middle - 6 else x1 + 80
                    if p.get("header"):  # one line on an otherwise empty row: use what is free
                        limit = page_rect.width
                    limit = min(
                        [limit, page_rect.width - 30]
                        + [
                            o[0] - 4
                            for o in others
                            if o[0] >= x1 and BlockShape.share_a_row(o, p["bbox"])
                        ]
                    )
                    x1 = max(x1, limit)

            # free space above and below
            above = [o[3] for o in others if o[3] <= y0 + 1 and o[0] < x1 and o[2] > x0]
            p["above"] = max(y0 - max(above + [20]) - 1, 0)
            below = [o[1] for o in others if o[1] >= y1 - 1 and o[0] < x1 and o[2] > x0]
            bottom = min(below + [page_rect.height - 20]) - 1
            p["room"] = [
                x0,
                y0 - 0.5,
                x1,
                max(y1, min(bottom, y1 + 2 * p["size"] + 0.15 * (y1 - y0))) + 0.5,
            ]
