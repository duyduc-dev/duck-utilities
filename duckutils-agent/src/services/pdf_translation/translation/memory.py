"""Paragraphs already translated (the short and long term memory of DelTA)."""

import bisect
import re

from src.agents.pdf_translation.prompts import MEMORY_PROMPT
from src.services.pdf_translation.translation.text_rules import TextRules

_RECENT = 3  # the paragraphs just before are always sent
_RELEVANT = 2  # plus the earlier ones that share the most words
_CHARS = 300  # of each side of a passage
_LONG_WORD = re.compile(r"[^\W\d_]{5,}")


class TranslationMemory:
    """Call from outside: add, note.

    Pages are translated in parallel, so paragraphs arrive in any order: each keeps its place in
    the document, and a request recalls only those before its own that are already translated.
    """

    def __init__(self):
        self.pairs: list[tuple[tuple[int, int], str, str]] = []  # (place, source, translation)

    def add(self, start: int, sources: list[str], translations: list[str]) -> None:
        """`start` is the place of the first of these paragraphs in the document."""
        for index, (source, translation) in enumerate(zip(sources, translations)):
            if source.strip() and translation:
                bisect.insort(self.pairs, (
                    (start, index),
                    TextRules.strip_styles(source),
                    TextRules.strip_styles(translation),
                ))

    def note(self, texts: list[str], before: int) -> str:
        """The part of the system prompt that recalls what fits the paragraphs at `before`."""
        known = [(source, translation) for place, source, translation in self.pairs
                 if place[0] < before]
        if not known:
            return ""
        wanted = TranslationMemory._words(" ".join(texts))
        earlier = known[:-_RECENT]
        shared = [len(wanted & TranslationMemory._words(source)) for source, _ in earlier]
        # DelTA asks a model or an embedding which are relevant; shared words cost no request
        best = sorted((i for i, n in enumerate(shared) if n >= 2), key=lambda i: -shared[i])[
            :_RELEVANT
        ]
        chosen = [earlier[i] for i in sorted(best)] + known[-_RECENT:]
        return MEMORY_PROMPT.format(
            pairs="\n".join(
                f"Source: {source[-_CHARS:]}\nTranslation: {translation[-_CHARS:]}"
                for source, translation in chosen
            )
        )

    @staticmethod
    def _words(text: str) -> set[str]:
        return {word.lower() for word in _LONG_WORD.findall(text)}
