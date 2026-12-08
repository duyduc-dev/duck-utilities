"""Questions about where lines and blocks sit on the page."""

import pymupdf
import re

from src.services.pdf_translation.layout.text import SpanText


class BlockShape:
    """Questions about where lines and blocks sit on the page."""

    @staticmethod
    def covered(box, regions) -> bool:
        """Whether most of the box lies in the regions."""
        area = pymupdf.Rect(box).get_area()
        inside = sum((pymupdf.Rect(box) & region).get_area() for region in regions)
        return area > 0 and inside >= 0.6 * area

    @staticmethod
    def share_a_row(a, b) -> bool:
        overlap = min(a[3], b[3]) - max(a[1], b[1])
        return overlap > 0.5 * min(a[3] - a[1], b[3] - b[1])

    @staticmethod
    def is_prose(lines: list) -> bool:
        """Mostly ordinary words, several per row: running text, even if its words are spread out."""
        rows = 1 + sum(
            not BlockShape.share_a_row(a["bbox"], b["bbox"]) for a, b in zip(lines, lines[1:])
        )
        words = " ".join(SpanText.text(line) for line in lines).split()
        plain = sum(bool(re.fullmatch(r"[a-z][a-z\-’']*[.,;:)]?", w)) for w in words)
        return len(words) >= 6 * rows and plain > 0.45 * len(words)

    @staticmethod
    def is_tabular(block) -> bool:
        """Several separate pieces side by side: a table, an author list, a row of labels."""
        lines = block["lines"]
        if BlockShape.is_prose(lines):
            return False
        side_by_side = sum(
            1
            for a, b in zip(lines, lines[1:])
            if BlockShape.share_a_row(a["bbox"], b["bbox"])
            and b["bbox"][0] - a["bbox"][2] > a["spans"][0]["size"]
        )
        return side_by_side >= max(1, len(lines) // 4)

    @staticmethod
    def union(boxes: list) -> tuple:
        return (
            min(b[0] for b in boxes),
            min(b[1] for b in boxes),
            max(b[2] for b in boxes),
            max(b[3] for b in boxes),
        )

    @staticmethod
    def rows(spans: list) -> list:
        """Group spans into visual lines, ordered left to right."""
        main = max(s["size"] for s in spans)
        center = lambda s: (s["bbox"][1] + s["bbox"][3]) / 2

        # the height of each visual line, from the full-size spans
        anchors: list[float] = []
        for s in sorted((s for s in spans if s["size"] >= 0.85 * main), key=center):
            if not anchors or center(s) - anchors[-1] > 0.55 * main:
                anchors.append(center(s))

        # full-size spans go to the closest row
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

        # each small one goes next to the text it follows
        for s in small:
            near = [i for i in range(len(anchors)) if abs(anchors[i] - center(s)) < main]
            if near:
                row = min(
                    near,
                    key=lambda i: min([abs(s["bbox"][0] - f["bbox"][2]) for f in full[i]] or [1e9]),
                )
            else:
                row = min(range(len(anchors)), key=lambda i: abs(anchors[i] - center(s)))
            rows[row].append(s)

        lines = []
        for anchor, row in zip(anchors, rows):
            if not row:
                continue

            # left to right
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

            # a space where two spans are visibly apart
            spaced = [row[0]]
            for previous, s in zip(row, row[1:]):
                gap = s["bbox"][0] - previous["bbox"][2]
                if gap > 0.15 * s["size"] and not previous["text"].endswith(" "):
                    s = {
                        **s,
                        "text": " " + s["text"].lstrip(),
                    }
                spaced.append(s)

            # the height comes from the full-size text only
            full_size = [s["bbox"] for s in row if s["size"] >= 0.85 * main] or [
                s["bbox"] for s in row
            ]
            left, _, right, _ = BlockShape.union([s["bbox"] for s in row])
            _, top, _, bottom = BlockShape.union(full_size)
            lines.append(
                {
                    "spans": spaced,
                    "bbox": (left, top, right, bottom),
                    "dir": (1.0, 0.0),
                }
            )
        return lines
