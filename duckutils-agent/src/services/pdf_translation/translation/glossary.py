"""Settles, once per document, how its recurring terms are worded."""

import re

from src.agents.pdf_translation.prompts import TERMS_PROMPT
from src.core.logging import get_logger
from src.services.pdf_translation.translation.line_translator import LineTranslator
from src.services.pdf_translation.translation.text_rules import TextRules
from src.services.pdf_translation.layout.model import Page

logger = get_logger(__name__)
_TERMS_SAMPLE_CHARS = 16000  # also the size below which one request sees nearly everything


class GlossaryBuilder:
    """Call from outside: build."""

    def __init__(self, lines: LineTranslator):
        self.lines = lines

    async def build(self, pages: list[Page]) -> None:
        """Fill the glossary of the line translator."""
        # terms the author emphasized, so every batch words them the same way
        terms = self._repeated_terms(pages)
        if terms:
            try:
                translations = await self.lines.translate(terms)
                self.lines.glossary.update(
                    {
                        term: TextRules.strip_styles(text)
                        for term, text in zip(terms, translations)
                        if text
                    }
                )
            except (
                Exception
            ) as exc:  # the glossary only improves wording: never fail the run for it
                logger.warning("glossary_failed", error=type(exc).__name__)

        # terms that come back through a long document
        known = {term.lower() for term in self.lines.glossary}
        common = await self._common_terms(pages)
        self.lines.glossary.update({a: b for a, b in common.items() if a.lower() not in known})

    async def _common_terms(self, pages: list[Page]) -> dict[str, str]:
        """Ask the model which terms come back through a long document, and how to word them."""
        texts = [TextRules.plain_text(page) for page in pages]
        document = " ".join(texts).lower()
        if len(document) <= _TERMS_SAMPLE_CHARS // 2:
            return {}
        share = _TERMS_SAMPLE_CHARS // len(texts)  # the start of every page
        try:
            reply = await self.lines.ask(
                TERMS_PROMPT.format(**self.lines.languages),
                "\n".join(text[:share] for text in texts),
            )
        except Exception as exc:  # the glossary only improves wording: never fail the run for it
            logger.warning("terms_failed", error=type(exc).__name__)
            return {}
        terms = {}
        for line in reply.splitlines():
            term, found, translation = line.partition("=>")
            term, translation = term.strip(" -*•\t"), translation.strip()
            # only short terms that really are in the document
            if (
                found
                and translation
                and 2 < len(term) <= 60
                and len(translation) <= 80
                and term.lower() in document
            ):
                terms[term] = translation
        return dict(list(terms.items())[:30])

    @staticmethod
    def _repeated_terms(pages: list[Page], limit: int = 20) -> list[str]:
        """Terms the author emphasized that come back through the document."""
        texts = [block["text"] for page in pages for block in page["text_blocks"]]
        plain = TextRules.strip_styles(" ".join(texts)).lower()
        counts: dict[str, int] = {}
        for phrase in re.findall(r"<[bi]>(.*?)</[bi]>", " ".join(texts)):
            term = phrase.strip(" .,:;()").lower()
            if 2 <= len(term.split()) <= 4 and term not in counts:
                counts[term] = len(re.findall(rf"(?<!\w){re.escape(term)}(?!\w)", plain))
        return sorted((t for t, n in counts.items() if n >= 3), key=lambda t: -counts[t])[:limit]
