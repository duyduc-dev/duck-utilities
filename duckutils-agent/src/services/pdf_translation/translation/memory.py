"""Paragraphs already translated (the short and long term memory of DelTA)."""

import re

from src.agents.pdf_translation.prompts import MEMORY_PROMPT
from src.services.pdf_translation.translation.text_rules import TextRules

_RECENT = 3  # the paragraphs just before are always sent
_RELEVANT = 2  # plus the earlier ones that share the most words
_CHARS = 300  # of each side of a passage
_LONG_WORD = re.compile(r"[^\W\d_]{5,}")


class TranslationMemory:
    """Call from outside: add, note."""

    def __init__(self):
        self.pairs: list[tuple[str, str]] = []  # (source, translation), in document order

    def add(self, sources: list[str], translations: list[str]) -> None:
        self.pairs += [
            (TextRules.strip_styles(a), TextRules.strip_styles(b))
            for a, b in zip(sources, translations)
            if a.strip() and b
        ]

    def note(self, texts: list[str]) -> str:
        """The part of the system prompt that recalls what fits these paragraphs."""
        if not self.pairs:
            return ""
        wanted = TranslationMemory._words(" ".join(texts))
        earlier = self.pairs[:-_RECENT]
        shared = [len(wanted & TranslationMemory._words(source)) for source, _ in earlier]
        # DelTA asks a model or an embedding which are relevant; shared words cost no request
        best = sorted((i for i, n in enumerate(shared) if n >= 2), key=lambda i: -shared[i])[
            :_RELEVANT
        ]
        chosen = [earlier[i] for i in sorted(best)] + self.pairs[-_RECENT:]
        return MEMORY_PROMPT.format(
            pairs="\n".join(
                f"Source: {source[-_CHARS:]}\nTranslation: {translation[-_CHARS:]}"
                for source, translation in chosen
            )
        )

    @staticmethod
    def _words(text: str) -> set[str]:
        return {word.lower() for word in _LONG_WORD.findall(text)}
