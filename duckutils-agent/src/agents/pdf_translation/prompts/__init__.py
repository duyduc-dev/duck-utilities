"""Prompts of the PDF translation agent."""
from src.agents.pdf_translation.prompts.glossary import GLOSSARY_PROMPT, TERMS_PROMPT
from src.agents.pdf_translation.prompts.translate import SYSTEM_PROMPT, USER_PROMPT, CONTEXT_PROMPT, SHORTER_PROMPT

__all__ = ['CONTEXT_PROMPT', 'GLOSSARY_PROMPT', 'SHORTER_PROMPT', 'SYSTEM_PROMPT', 'TERMS_PROMPT', 'USER_PROMPT']
