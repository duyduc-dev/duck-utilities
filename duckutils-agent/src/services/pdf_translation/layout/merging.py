"""Puts back together, or apart, the blocks the PDF cut in the wrong places."""

import re

import pymupdf

from src.services.pdf_translation.layout.shapes import BlockShape
from src.services.pdf_translation.layout.text import SpanText

_SECTION_NUMBER = re.compile(r"^(\d+(\.\d+)*|[A-Z](\.\d+)*)\.?$")
_LIST_MARKER = re.compile(r"^(\(\d{1,2}\)|\([a-z]\)|•|–\s)")


class BlockMerger:
    """Puts back together, or apart, the blocks the PDF cut in the wrong places."""

    @staticmethod
    def merge_fractions(blocks: list, bars: list) -> list:
        """Turn stacked fractions (H over 4) into "H/4" in the line they belong to.

        A fraction bar is a drawing, so it would otherwise stay and strike through the translation.
        Blocks that use one get "bars" and "erase": what else to remove when they are replaced.
        """
        for bar in bars:
            near = pymupdf.Rect(bar.x0, bar.y0 - 7, bar.x1, bar.y1 + 7)
            touching = [b for b in blocks if pymupdf.Rect(b["bbox"]).intersects(near)]
            spans = [
                s
                for b in touching
                for line in b["lines"]
                for s in line["spans"]
                if s["text"].strip()
            ]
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
                "text": "".join(s["text"].strip() for s in top)
                + "/"
                + "".join(s["text"].strip() for s in bottom),
                "bbox": (bar.x0, middle - size / 2, bar.x1, middle + size / 2),
                "origin": None,
            }
            spans = [s for s in spans if s not in top and s not in bottom] + [fraction]
            merged = {
                "lines": BlockShape.rows(spans),
                "bars": [bar] + [x for b in touching for x in b.get("bars", [])],
                "erase": [s["bbox"] for s in top + bottom]
                + [x for b in touching for x in b.get("erase", [])],
            }
            merged["bbox"] = BlockShape.union([line["bbox"] for line in merged["lines"]])
            position = blocks.index(touching[0])
            blocks = [b for b in blocks if b not in touching]
            blocks.insert(position, merged)
        return blocks

    @staticmethod
    def split_running_header(blocks: list, page_height: float) -> list:
        """A title sharing the top row with the venue or authors is not a table: translate the
        title and leave the short pieces as they are."""
        result = []
        for block in blocks:
            lines = block["lines"]
            # a venue or date has numbers in it; a title is several plain words
            titles = [
                len(SpanText.text(line).split()) >= 6 and not re.search(r"\d", SpanText.text(line))
                for line in lines
            ]
            if (
                block["bbox"][3] < 0.1 * page_height
                and len(lines) > 1
                and any(titles)
                and all(
                    BlockShape.share_a_row(a["bbox"], b["bbox"]) for a, b in zip(lines, lines[1:])
                )
            ):
                result += [
                    {
                        "lines": [line],
                        "bbox": tuple(line["bbox"]),
                        "keep": not title,
                        "heading": title,
                        "header": title,
                    }
                    for line, title in zip(lines, titles)
                ]
            else:
                result.append(block)
        return result

    @staticmethod
    def split_headings(blocks: list) -> list:
        """Cut section numbers off their titles: the number stays untouched, the title is translated."""
        result = []
        for block in blocks:
            lines = block["lines"]
            numbers = [
                i
                for i, (line, title) in enumerate(zip(lines, lines[1:]))
                if _SECTION_NUMBER.match(SpanText.text(line).strip())
                and SpanText.is_bold(line["spans"][0])
                and SpanText.is_bold(title["spans"][0])
                and BlockShape.share_a_row(line["bbox"], title["bbox"])
            ]
            if not numbers:
                result.append(block)
                continue
            group: list = []
            titled = False  # whether the group is the title of a numbered section
            for i, line in enumerate(lines + [None]):
                if line is None or i in numbers:
                    if group:
                        result.append(
                            {
                                **block,
                                "lines": group,
                                "bbox": BlockShape.union([x["bbox"] for x in group]),
                                "heading": titled,
                            }
                        )
                    group, titled = [], True
                else:
                    group.append(line)
            # kept as blocks of their own so that new text does not grow over them
            result += [
                {
                    "lines": [lines[i]],
                    "bbox": tuple(lines[i]["bbox"]),
                    "keep": True,
                }
                for i in numbers
            ]
        return result

    @staticmethod
    def merge_scripts(blocks: list) -> list:
        """A formula with stacked scripts can cut a line into two blocks: join them again."""
        result: list = []
        for block in blocks:
            if result and not block.get("keep") and not result[-1].get("keep"):
                last, following = result[-1]["lines"][-1], block["lines"][0]
                if (
                    -12 < following["bbox"][0] - last["bbox"][2] < 6
                    and min(last["bbox"][3], following["bbox"][3])
                    - max(last["bbox"][1], following["bbox"][1])
                    > 2
                    and BlockShape.is_prose(result[-1]["lines"] + block["lines"])
                ):
                    previous = result.pop()
                    block = {
                        "lines": previous["lines"] + block["lines"],
                        "bbox": BlockShape.union([previous["bbox"], block["bbox"]]),
                        "bars": previous.get("bars", []) + block.get("bars", []),
                        "erase": previous.get("erase", []) + block.get("erase", []),
                    }
            result.append(block)
        return result

    @staticmethod
    def merge_wrapped(blocks: list) -> list:
        """Some PDFs make one block per line (list items): join them back into paragraphs."""
        result: list = []
        for block in blocks:
            if result and BlockMerger._continues(result[-1], block):
                previous = result.pop()
                block = {
                    "lines": previous["lines"] + block["lines"],
                    "bbox": BlockShape.union([previous["bbox"], block["bbox"]]),
                    "bars": previous.get("bars", []) + block.get("bars", []),
                    "erase": previous.get("erase", []) + block.get("erase", []),
                }
            result.append(block)
        return result

    @staticmethod
    def _continues(first: dict, second: dict) -> bool:
        """Whether `second` is the next line of the paragraph that `first` ends in the middle of."""
        if first.get("keep") or second.get("keep"):
            return False
        last, following = first["lines"][-1], second["lines"][0]
        size = BlockMerger._main_size(last)
        pitch = following["bbox"][1] - last["bbox"][1]
        right = max(line["bbox"][2] for line in second["lines"])
        return (
            0.6 * size < pitch < 1.4 * size
            and abs(BlockMerger._main_size(following) - size) < 0.4
            and SpanText.is_bold(last["spans"][-1]) == SpanText.is_bold(following["spans"][0])
            and -12 < following["bbox"][0] - last["bbox"][0] < 20
            and last["bbox"][2] - last["bbox"][0] > 15 * size  # a full line of running text
            and right <= last["bbox"][2] + 3
            and (len(second["lines"]) == 1 or last["bbox"][2] >= right - 3)
            and not _LIST_MARKER.match(SpanText.text(following).strip())
        )

    @staticmethod
    def _main_size(line) -> float:
        return max(line["spans"], key=lambda s: len(s["text"]))["size"]
