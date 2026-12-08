"""Proper nouns and how they were first translated (the proper noun records of DelTA)."""

from src.agents.pdf_translation.prompts import NAMES_CONTEXT_PROMPT, NAMES_PROMPT
from src.core.logging import get_logger
from src.services.pdf_translation.translation.line_translator import LineTranslator
from src.services.pdf_translation.translation.text_rules import TextRules

logger = get_logger(__name__)


class NameRecord:
    """Call from outside: learn, note."""

    def __init__(self, lines: LineTranslator):
        self.lines = lines
        self.names: dict[str, str] = {}  # source name -> its first translation

    async def learn(self, sources: list[str], translations: list[str]) -> None:
        """Add the names of a translated batch. A name keeps the wording it got first."""
        source = TextRules.strip_styles("\n".join(sources))
        translation = TextRules.strip_styles("\n".join(translations))
        try:
            reply = await self.lines.ask(
                NAMES_PROMPT.format(**self.lines.languages),
                f"Source:\n{source}\n\nTranslation:\n{translation}",
            )
        except Exception as exc:  # the record only improves wording: never fail the run for it
            logger.warning("names_failed", error=type(exc).__name__)
            return
        for line in reply.splitlines():
            name, found, wording = line.partition("=>")
            name, wording = name.strip(' -*•\t"'), wording.strip(' "')
            # only short names that really are in this batch, on both sides
            if (
                found
                and 1 < len(name) <= 60
                and 0 < len(wording) <= 80
                and name in source
                and wording in translation
            ):
                self.names.setdefault(name, wording)

    def note(self, texts: list[str]) -> str:
        """The part of the system prompt for the names found in these paragraphs."""
        text = TextRules.strip_styles("\n".join(texts))
        names = [
            f"- {name} => {wording}"
            for name, wording in self.names.items()
            if TextRules.mentions(text, name)
        ]
        return NAMES_CONTEXT_PROMPT.format(names="\n".join(names)) if names else ""
