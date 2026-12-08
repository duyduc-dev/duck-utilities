"""The representation shared by reading, translating and writing a PDF.

A new source of paragraphs, such as a layout model or OCR, must fill every required field.
Plain dictionaries at run time, so the pages can be passed between the steps as they are.
Boxes are (left, top, right, bottom) in PDF points.
"""

from typing import NotRequired, TypedDict

Box = tuple[float, float, float, float] | list[float]


class Paragraph(TypedDict):
    # what it says
    text: str  # with <b>, <i>, ^{..} and _{..} marks
    translated_text: NotRequired[str]  # added by translation

    # where it was
    lines: list[Box]  # the text to remove
    bbox: Box
    baseline: float | None  # of the first line
    bars: list[Box]  # fraction bars and underlines to remove with it
    erase: list[Box]  # more text to remove, outside the lines

    # how it looked
    size: float
    line_height: float  # as a multiple of the size
    color: int  # 0xRRGGBB
    citation_color: int | None
    bold: bool
    italic: bool
    serif: bool
    small_caps: list[str]  # words set in small capitals

    # how to write the translation
    align: str  # "left", "center" or "justify"
    indent: float  # of the first line
    room: Box  # the space the translation may use
    above: float  # free height over it
    column: tuple[float, float]  # left and right of the column it is in
    alone: bool  # no running text around to give the column width
    header: bool  # a running title at the top of the page
    scanned: NotRequired[bool]  # read by OCR: the original is a picture, painted over


class Page(TypedDict):
    page_num: NotRequired[int]  # added once the pages of a document are collected
    text_blocks: list[Paragraph]
