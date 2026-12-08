"""One request to the model: some paragraphs in, their translations out."""

import re

from src.agents.pdf_translation.prompts import (
    CONTEXT_PROMPT,
    GLOSSARY_PROMPT,
    SUMMARY_CONTEXT_PROMPT,
    SYSTEM_PROMPT,
    USER_PROMPT,
)
from src.core.logging import get_logger
from src.llm.types import ChatCompletionRequest, ChatMessage
from src.services.pdf_translation.translation.text_rules import TextRules

logger = get_logger(__name__)
_CONTEXT_CHARS = 400  # of the neighboring text, on each side of a batch


class LineTranslator:
    """Holds the languages and the glossary that every request of a document shares.

    Call from outside: translate, ask.
    """

    def __init__(
        self,
        provider,
        model: str,
        source_language: str,
        target_language: str,
    ):
        self.provider = provider
        self.model = model
        self.source_language = source_language
        self.target_language = target_language
        self.languages = {
            "source_language": TextRules.language_name(source_language),
            "target_language": TextRules.language_name(target_language),
        }
        self.glossary: dict[str, str] = {}  # term -> translation
        self.summary = ""  # what the document is about

    async def translate(
        self,
        texts: list[str],
        context: tuple[str, str] = ("", ""),  # source text before and after these paragraphs
        note: str = "",  # added to the system prompt
    ) -> list[str]:
        """Translate some paragraphs with a single request. Returns one string per paragraph."""
        system = SYSTEM_PROMPT.format(**self.languages)
        if self.summary:
            system += SUMMARY_CONTEXT_PROMPT.format(summary=self.summary)
        if self.glossary:
            system += GLOSSARY_PROMPT.format(
                terms="\n".join(f"- {a} => {b}" for a, b in self.glossary.items())
            )
        system += note
        before, after = (TextRules.strip_styles(text) for text in context)
        surroundings = ""
        if before or after:
            surroundings = CONTEXT_PROMPT.format(
                before=before[-_CONTEXT_CHARS:], after=after[:_CONTEXT_CHARS]
            )

        translated: dict[int, str] = {}
        pending = list(range(len(texts)))
        for _ in range(2):  # the second round repeats only the paragraphs that came back wrong
            numbered = "\n".join(f"[[{n + 1}]] {texts[i]}" for n, i in enumerate(pending))
            reply = await self.ask(
                system, surroundings + USER_PROMPT.format(paragraphs=numbered, **self.languages)
            )
            pieces = re.split(r"\[\[(\d+)\]\]", reply)
            # Matched by number, so a missing paragraph never moves the others
            found = {
                int(number): " ".join(text.split())
                for number, text in zip(pieces[1::2], pieces[2::2])
            }

            wrong = []
            for n, i in enumerate(pending):
                text = TextRules.keep_capital(texts[i], found.get(n + 1, ""))
                if text:
                    translated[i] = text
                if not text or TextRules.looks_wrong(texts[i], text, self.target_language):
                    wrong.append(i)
            pending = wrong
            if not pending:
                break

        if not translated:
            raise RuntimeError("The model did not return any translation in the expected format")
        if pending:
            logger.warning("translation_problem_paragraphs", sent=len(texts), problems=len(pending))
        return [translated.get(i, "") for i in range(len(texts))]

    async def ask(self, system: str, user: str) -> str:
        response = await self.provider.chat_completion(
            ChatCompletionRequest(
                model=self.model,
                messages=[
                    ChatMessage(
                        role="system",
                        content=system,
                    ),
                    ChatMessage(
                        role="user",
                        content=user,
                    ),
                ],
                temperature=0.3,
                max_tokens=8000,
            )
        )
        return (response.choices[0]["message"]["content"] if response.choices else "") or ""
