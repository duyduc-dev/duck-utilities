"""Translates the extracted pages with the configured model."""
from typing import Any, Awaitable, Callable

from src.core.config import Settings
from src.llm.providers import PROVIDER_BUILDERS
from src.llm.types import ModelConfig, ModelProvider
from src.services.pdf_translation.translation.page_translator import PdfTranslator


class PdfTranslationService:
    def __init__(self, settings: Settings):
        self.settings = settings

    async def translate(
        self,
        extracted_content: dict[str, Any],
        source_language: str,
        target_language: str,
        on_page: Callable[..., Awaitable[None]] | None = None,
        done_pages: dict[int, list[str]] | None = None,  # already translated: page -> line by line
    ) -> dict[str, Any]:
        """Translate through the free-claude-code proxy."""
        settings = self.settings
        provider = PROVIDER_BUILDERS["free_claude_code"](ModelConfig(
            provider=ModelProvider.FREE_CLAUDE_CODE,
            model=settings.default_model,
            temperature=0.3,
            max_tokens=8000,
            timeout_seconds=settings.free_claude_code_timeout_seconds,
            max_retries=settings.free_claude_code_max_retries,
        ))
        translator = PdfTranslator(
            provider, settings.default_model, source_language, target_language,
            batch_chars=settings.pdf_translation_batch_chars,
            concurrency=settings.pdf_translation_concurrency,
        )
        try:
            pages = await translator.translate_pages(extracted_content["pages"], on_page, done_pages)
        finally:
            await provider.close()
        return {"pages": pages, "total_pages": len(pages)}
