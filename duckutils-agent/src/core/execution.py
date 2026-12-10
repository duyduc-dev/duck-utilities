"""Public names accepted by the chat API and intent router."""

from enum import StrEnum


class ExecutionName(StrEnum):
    PDF_TRANSLATION = "pdf_translation"
    PDF_TO_WORD = "pdf_to_word"
    CHAT = "chat"
