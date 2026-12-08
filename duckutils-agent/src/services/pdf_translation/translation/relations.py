"""Parts of the document a paragraph depends on, however far away they are."""

import re

from src.agents.pdf_translation.prompts import RELATED_PROMPT
from src.services.pdf_translation.translation.text_rules import TextRules
from src.services.pdf_translation.layout.model import Page

# English captions and references. Section numbers are not part of the extracted titles,
# so "see Section 3" cannot be followed.
_CAPTION = re.compile(r"^(Figure|Fig\.|Table)\s*(\d+)\s*[.:|]")
_REFERENCE = re.compile(r"\b(Figures?|Figs?\.|Tables?)\s*(\d+)")
_CHARS = 300  # of a caption


class Relations:
    """Built once per document. Call from outside: note."""

    def __init__(self, pages: list[Page]):
        self.captions: dict[tuple[str, str], str] = {}  # ("T", "2") -> caption
        self.headings: dict[str, str] = {}  # paragraph -> the heading above it
        heading = ""
        for block in (block for page in pages for block in page["text_blocks"]):
            text = TextRules.strip_styles(block["text"])
            caption = _CAPTION.match(text)
            if caption:
                self.captions.setdefault((caption[1][0], caption[2]), text)
            elif block.get("bold") and len(block.get("lines", [])) <= 2 and len(text.split()) <= 12:
                heading = text
            elif heading:
                self.headings.setdefault(block["text"], heading)

    def note(self, texts: list[str]) -> str:
        """The part of the system prompt for the heading and captions these paragraphs rely on."""
        if not texts:
            return ""
        parts = []
        heading = self.headings.get(texts[0])
        if heading:
            parts.append(f"Section: {heading}")
        plain = TextRules.strip_styles("\n".join(texts))
        for kind, number in dict.fromkeys((m[1][0], m[2]) for m in _REFERENCE.finditer(plain)):
            caption = self.captions.get((kind, number))
            if caption and caption not in plain:
                parts.append(caption[:_CHARS])
        return RELATED_PROMPT.format(parts="\n".join(parts)) if parts else ""
