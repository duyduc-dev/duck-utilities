"""Prompts of the PDF translation agent."""

from src.agents.pdf_translation.prompts.context import (
    MEMORY_PROMPT,
    NAMES_CONTEXT_PROMPT,
    NAMES_PROMPT,
    RELATED_PROMPT,
)
from src.agents.pdf_translation.prompts.glossary import (
    GLOSSARY_PROMPT,
    SUMMARY_CONTEXT_PROMPT,
    SUMMARY_PROMPT,
    TERMS_PROMPT,
)
from src.agents.pdf_translation.prompts.translate import (
    SYSTEM_PROMPT,
    USER_PROMPT,
    CONTEXT_PROMPT,
    SHORTER_PROMPT,
)

__all__ = [
    "CONTEXT_PROMPT",
    "GLOSSARY_PROMPT",
    "MEMORY_PROMPT",
    "NAMES_CONTEXT_PROMPT",
    "NAMES_PROMPT",
    "RELATED_PROMPT",
    "SHORTER_PROMPT",
    "SUMMARY_CONTEXT_PROMPT",
    "SUMMARY_PROMPT",
    "SYSTEM_PROMPT",
    "TERMS_PROMPT",
    "USER_PROMPT",
]
