"""LLM providers"""

from .base import BaseLLMProvider
from .free_claude_code import (
    FreeClaudeCodeProvider,
    create_free_claude_code_provider,
)

# Provider registry - maps provider name to factory function
PROVIDER_BUILDERS: dict[str, callable] = {
    "free_claude_code": create_free_claude_code_provider,
}

__all__ = [
    "BaseLLMProvider",
    "FreeClaudeCodeProvider",
    "create_free_claude_code_provider",
    "PROVIDER_BUILDERS",
]
