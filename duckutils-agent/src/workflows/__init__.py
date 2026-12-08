"""Workflows package."""

from src.workflows.base import WorkflowSpec
from src.workflows.pdf_to_word import PDF_TO_WORD_WORKFLOW
from src.workflows.pdf_translation import PDF_TRANSLATION_WORKFLOW

__all__ = ["WorkflowSpec", "PDF_TRANSLATION_WORKFLOW", "PDF_TO_WORD_WORKFLOW"]
