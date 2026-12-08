"""Translates the pages of one document, several requests at a time."""

import asyncio
import time
from collections import Counter
from typing import Awaitable, Callable

from src.agents.pdf_translation.prompts import SHORTER_PROMPT, SUMMARY_PROMPT
from src.core.logging import get_logger
from src.services.pdf_translation.layout import PageWriter
from src.services.pdf_translation.translation.glossary import GlossaryBuilder
from src.services.pdf_translation.translation.line_translator import LineTranslator
from src.services.pdf_translation.translation.memory import TranslationMemory
from src.services.pdf_translation.translation.name_record import NameRecord
from src.services.pdf_translation.translation.relations import Relations
from src.services.pdf_translation.translation.text_rules import TextRules
from src.services.pdf_translation.layout.model import Page, Paragraph

logger = get_logger(__name__)
_SUMMARY_SAMPLE_CHARS = 6000  # the start of a document: title, abstract, introduction
_SUMMARY_MAX_CHARS = 600


class PdfTranslator:
    """Call from outside: translate_pages."""

    def __init__(
        self,
        provider,
        model: str,
        source_language: str,
        target_language: str,
        *,
        batch_chars: int = 4000,
        concurrency: int = 1,
        name_record: bool = False,
        memory: bool = False,
        relations: bool = False,
    ):
        self.lines = LineTranslator(
            provider,
            model,
            source_language,
            target_language,
        )
        self.names = NameRecord(self.lines) if name_record else None
        self.memory = TranslationMemory() if memory else None  # makes translation go in order
        self.use_relations = relations
        self.relations: Relations | None = None
        self.batch_chars = batch_chars
        self.limit = asyncio.Semaphore(concurrency)  # requests at the same time
        self.repeated: dict[str, str] = {}  # text found on several pages -> translation

    async def translate_pages(
        self,
        pages: list[Page],
        on_page: Callable[..., Awaitable[None]] | None = None,
        done_pages: dict[int, list[str]] | None = None,  # already translated: page -> line by line
    ) -> list[Page]:
        """Return the pages in order, each paragraph with its `translated_text`."""
        done_pages = done_pages or {}
        if any(page["page_num"] not in done_pages for page in pages):
            # settle what must be worded the same everywhere
            await GlossaryBuilder(self.lines).build(pages)
            self.lines.summary = await self._summary(pages)

            # text found on several pages (running headers) is translated once
            counts = Counter(
                text
                for page in pages
                for text in {b["text"] for b in page["text_blocks"]}
                if text.strip()
            )
            texts = [text for text, n in counts.items() if n >= 3]
            if texts:
                try:
                    translations = await self.lines.translate(texts)
                    self.repeated.update(
                        {text: new for text, new in zip(texts, translations) if new}
                    )
                except Exception as exc:  # they are then translated page by page
                    logger.warning("repeated_text_failed", error=type(exc).__name__)

        if self.use_relations:
            self.relations = Relations(pages)

        def translate(page):
            return self._translate_page(
                page,
                pages,
                on_page,
                done_pages.get(page["page_num"]),
            )

        if self.memory:  # each page needs the translations before it
            translated = [await translate(page) for page in pages]
        else:
            tasks = [asyncio.create_task(translate(page)) for page in pages]
            try:
                # gather returns results in page order, whichever finishes first
                translated = await asyncio.gather(*tasks)
            finally:
                await PdfTranslator._stop(tasks)  # if one page failed, the others stop too
        logger.info("translation_quality", **TextRules.quality(translated, self.lines.glossary))
        return translated

    async def _summary(self, pages: list[Page]) -> str:
        """What the document is about, so each batch can choose words that fit the subject."""
        document = " ".join(TextRules.plain_text(page) for page in pages)
        if len(document) <= self.batch_chars:  # one request already sees all of it
            return ""
        try:
            reply = await self.lines.ask(SUMMARY_PROMPT, document[:_SUMMARY_SAMPLE_CHARS])
        except Exception as exc:  # the summary only improves wording: never fail the run for it
            logger.warning("summary_failed", error=type(exc).__name__)
            return ""
        return " ".join(reply.split())[:_SUMMARY_MAX_CHARS]

    def _to_send(self, page: Page) -> list[str]:
        return [
            block["text"]
            for block in page["text_blocks"]
            if block["text"].strip() and block["text"] not in self.repeated
        ]

    async def _translate_page(
        self,
        page: Page,
        pages: list[Page],
        on_page,
        reused: list[str] | None,
    ) -> Page:
        async def report(status, **details):
            if on_page:
                await on_page(page["page_num"], status, **details)

        # the whole document in order, so context also crosses page breaks
        document = [text for other in pages for text in self._to_send(other)]
        offset = sum(
            len(self._to_send(other)) for other in pages if other["page_num"] < page["page_num"]
        )
        started = None

        async def translate_batch(batch, start):
            nonlocal started
            end = start + len(batch)
            context = (
                document[start - 1] if start else "",
                document[end] if end < len(document) else "",
            )
            async with self.limit:
                if started is None:  # the first batch of this page
                    started = time.monotonic()
                    await report("running")
                result = await self.lines.translate(batch, context=context, note=self._note(batch))
                if self.names:
                    await self.names.learn(batch, result)
                if self.memory:
                    self.memory.add(batch, result)
                return result

        # group the texts of the page into requests of limited size
        grouped, size = [], 0
        for text in self._to_send(page) if reused is None else []:  # a reused page sends nothing
            if not grouped or size + len(text) > self.batch_chars:
                grouped.append([])
                size = 0
            grouped[-1].append(text)
            size += len(text)

        planned = []  # (batch, where it starts in the document)
        for batch in grouped:
            planned.append((batch, offset))
            offset += len(batch)

        batches = []
        try:
            if self.memory:
                results = [await translate_batch(*one) for one in planned]
            else:
                batches = [asyncio.create_task(translate_batch(*one)) for one in planned]
                results = await asyncio.gather(*batches)
        except Exception as exc:
            await report("failed", error=str(exc) or type(exc).__name__)
            raise
        finally:
            await PdfTranslator._stop(batches)

        # Map translations back to blocks
        translations = iter(
            reused if reused is not None else [line for batch in results for line in batch]
        )

        def translation(text):
            if not text.strip():
                return ""
            if reused is None and text in self.repeated:
                return self.repeated[text]
            return next(translations)

        translated = {
            **page,
            "text_blocks": [
                {
                    **block,
                    "translated_text": translation(block["text"]),
                }
                for block in page["text_blocks"]
            ],
        }
        if reused is None:
            await self._shorten(translated["text_blocks"])
        elif self.memory:  # a page kept from an earlier run is remembered too
            self.memory.add(
                [b["text"] for b in translated["text_blocks"]],
                [b["translated_text"] for b in translated["text_blocks"]],
            )
        elapsed_ms = int((time.monotonic() - started) * 1000) if started else 0
        await report("completed", page=translated, elapsed_ms=elapsed_ms)
        return translated

    def _note(self, texts: list[str], recall: bool = True) -> str:
        """What the optional records add to the system prompt of one request."""
        parts = [self.names, self.relations, self.memory if recall else None]
        return "".join(part.note(texts) for part in parts if part is not None)

    async def _shorten(self, blocks: list[Paragraph]) -> None:
        """Translate again, with a character limit, what would be written in a much smaller font."""

        async def shorten(block, characters):
            try:
                async with self.limit:
                    text = (
                        await self.lines.translate(
                            [block["text"]],
                            note=self._note([block["text"]], recall=False)
                            + SHORTER_PROMPT.format(limit=characters),
                        )
                    )[0]
            except Exception as exc:  # the longer translation is still good
                logger.warning("shorten_failed", error=type(exc).__name__)
                return
            old = block["translated_text"]
            if (
                text
                and len(text) < len(old)
                and TextRules.marks(text) == TextRules.marks(block["text"])
                and not TextRules.looks_wrong(block["text"], text, self.lines.target_language)
            ):
                block["translated_text"] = text

        try:
            crowded = PageWriter.crowded(blocks)
        except Exception as exc:
            logger.warning("fit_check_failed", error=type(exc).__name__)
            return
        await asyncio.gather(
            *(
                shorten(blocks[i], characters)
                for i, characters in crowded.items()
                if blocks[i]["text"] not in self.repeated
            )
        )

    @staticmethod
    async def _stop(tasks: list) -> None:
        """Cancel what is still running and wait for it."""
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
