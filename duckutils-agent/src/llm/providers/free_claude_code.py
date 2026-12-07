"""Free Claude Code provider - uses local free-claude-code server (https://github.com/alishahryar1/free-claude-code)"""

from __future__ import annotations

import asyncio
import json
import uuid
from typing import Any, AsyncGenerator, Dict, List, Optional

import httpx

from ...core.config import get_settings
from ..types import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
    ModelConfig,
    ModelProvider,
)
from .base import BaseLLMProvider


class FreeClaudeCodeProvider(BaseLLMProvider):
    """Provider that uses the local free-claude-code server"""

    def __init__(self, config: ModelConfig):
        super().__init__(config)
        self.settings = get_settings()
        self.base_url = config.base_url or self.settings.free_claude_code_base_url or "http://localhost:8082"
        self.api_key = config.api_key or self.settings.free_claude_code_api_key or "free-claude-code"
        self.timeout = config.timeout_seconds or self.settings.free_claude_code_timeout_seconds
        self.max_retries = config.max_retries or self.settings.free_claude_code_max_retries
        self._client: Optional[httpx.AsyncClient] = None

    async def _get_client(self) -> httpx.AsyncClient:
        """Get or create HTTP client"""
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                timeout=httpx.Timeout(self.timeout),
            )
        return self._client

    async def close(self) -> None:
        """Close HTTP client"""
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def _messages_to_openai_format(self, messages: List[ChatMessage]) -> List[Dict[str, Any]]:
        """Convert messages to OpenAI format"""
        formatted = []
        for msg in messages:
            formatted.append({
                "role": msg.role,
                "content": msg.content,
            })
        return formatted

    async def chat_completion(
        self,
        request: ChatCompletionRequest,
    ) -> ChatCompletionResponse:
        """Execute chat completion via free-claude-code server"""

        client = await self._get_client()

        # Prepare request
        payload = {
            "model": request.model,
            "messages": self._messages_to_openai_format(request.messages),
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
            "stream": False,
        }

        if request.tools:
            payload["tools"] = request.tools
        if request.tool_choice:
            payload["tool_choice"] = request.tool_choice

        # Add extra params
        payload.update(request.extra_params)

        # Execute with retries
        last_error = None
        for attempt in range(self.max_retries + 1):
            try:
                response = await client.post("/v1/chat/completions", json=payload)
                response.raise_for_status()
                data = response.json()

                # Sanitize usage dict to only include integer values
                usage = data.get("usage")
                if usage:
                    sanitized_usage = {}
                    for k, v in usage.items():
                        if isinstance(v, int):
                            sanitized_usage[k] = v
                        elif isinstance(v, dict):
                            # Skip nested dicts like completion_tokens_details
                            pass
                        else:
                            sanitized_usage[k] = v
                    usage = sanitized_usage if sanitized_usage else None

                return ChatCompletionResponse(
                    id=data.get("id", f"chatcmpl-{uuid.uuid4().hex[:8]}"),
                    model=data.get("model", request.model),
                    choices=data.get("choices", []),
                    usage=usage,
                    created=data.get("created", int(asyncio.get_event_loop().time())),
                )

            except httpx.HTTPStatusError as e:
                last_error = RuntimeError(f"HTTP {e.response.status_code}: {e.response.text}")
                if e.response.status_code >= 500 and attempt < self.max_retries:
                    await asyncio.sleep(2 ** attempt)  # Exponential backoff
                    continue
                raise
            except httpx.RequestError as e:
                last_error = RuntimeError(f"Request failed: {str(e)}")
                if attempt < self.max_retries:
                    await asyncio.sleep(2 ** attempt)
                    continue
                raise
            except Exception as e:
                last_error = RuntimeError(f"Unexpected error: {str(e)}")
                if attempt < self.max_retries:
                    await asyncio.sleep(2 ** attempt)
                    continue
                raise

        raise last_error or RuntimeError("Max retries exceeded")

    async def chat_completion_stream(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Stream chat completion via free-claude-code server"""

        client = await self._get_client()

        payload = {
            "model": request.model,
            "messages": self._messages_to_openai_format(request.messages),
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
            "stream": True,
        }

        if request.tools:
            payload["tools"] = request.tools
        if request.tool_choice:
            payload["tool_choice"] = request.tool_choice

        payload.update(request.extra_params)

        async with client.stream("POST", "/v1/chat/completions", json=payload) as response:
            response.raise_for_status()

            async for line in response.aiter_lines():
                if not line.strip():
                    continue

                if line.startswith("data: "):
                    data_str = line[6:]  # Remove "data: "
                    if data_str.strip() == "[DONE]":
                        break

                    try:
                        chunk = json.loads(data_str)
                        yield chunk
                    except json.JSONDecodeError:
                        continue

    async def list_models(self) -> List[Dict[str, Any]]:
        """List available models"""
        client = await self._get_client()
        response = await client.get("/v1/models")
        response.raise_for_status()
        data = response.json()
        return data.get("data", [])


def create_free_claude_code_provider(config: Optional[ModelConfig] = None) -> FreeClaudeCodeProvider:
    """Factory function to create FreeClaudeCodeProvider"""
    if config is None:
        settings = get_settings()
        config = ModelConfig(
            provider=ModelProvider.FREE_CLAUDE_CODE,
            model=settings.free_claude_code_model,
            base_url=settings.free_claude_code_base_url,
            api_key=settings.free_claude_code_api_key,
            timeout_seconds=settings.free_claude_code_timeout_seconds,
            max_retries=settings.free_claude_code_max_retries,
        )
    return FreeClaudeCodeProvider(config)