"""Base interface for LLM providers"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, AsyncGenerator, Dict, List, Optional

from ..types import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
    ModelConfig,
)


class BaseLLMProvider(ABC):
    """Abstract base class for LLM providers"""

    def __init__(self, config: ModelConfig):
        self.config = config

    @abstractmethod
    async def chat_completion(
        self,
        request: ChatCompletionRequest,
    ) -> ChatCompletionResponse:
        """Execute chat completion"""
        ...

    @abstractmethod
    async def chat_completion_stream(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Stream chat completion"""
        ...

    @abstractmethod
    def stream_text(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncGenerator[Dict[str, str], None]:
        """Stream a plain-text answer: {"text": piece} items, then {"finish_reason": ...}"""
        ...

    @abstractmethod
    async def list_models(self) -> List[Dict[str, Any]]:
        """List available models"""
        ...

    async def close(self) -> None:
        """Close any resources"""
        pass


# Type alias for provider builder function
ProviderBuilder = BaseLLMProvider
