"""Free Claude Code provider - uses local free-claude-code server (https://github.com/alishahryar1/free-claude-code)"""

from __future__ import annotations

import asyncio
import json
import random
import uuid
from typing import Any, AsyncGenerator, Dict, List, Optional

import httpx

from ...core.logging import get_logger
from ...core.config import get_settings
from ..types import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
    ModelConfig,
    ModelProvider,
)
from .base import BaseLLMProvider


logger = get_logger(__name__)

# Seconds to wait after each 429, when the server does not say how long
RATE_LIMIT_WAITS = (15, 30, 60, 60, 120)

# Words in a 400 error -> the request field to leave out
_REFUSABLE = {"max_output_tokens": "max_tokens", "max_tokens": "max_tokens", "temperature": "temperature"}


def _retry_after(response: httpx.Response) -> float | None:
    try:
        return min(float(response.headers["retry-after"]), 300)
    except (KeyError, ValueError):
        return None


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

    async def _read_message(self, client: httpx.AsyncClient, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Call /v1/messages and collect the streamed text into a chat-style answer"""
        text: List[str] = []
        stop_reason = None
        finished = False
        async with client.stream("POST", "/v1/messages", json=payload) as response:
            if response.is_error:
                await response.aread()  # so the error message can be read
                response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                event = json.loads(line[5:])
                kind = event.get("type")
                if kind == "content_block_delta" and event["delta"].get("type") == "text_delta":
                    text.append(event["delta"]["text"])
                elif kind == "message_delta":
                    stop_reason = event["delta"].get("stop_reason")
                elif kind == "message_stop":
                    finished = True
                elif kind == "error":
                    raise RuntimeError(f"LLM stream failed: {event.get('error')}")
        if not finished:
            raise RuntimeError("LLM stream ended before the answer was complete")
        return {
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": "".join(text)},
                "finish_reason": "length" if stop_reason == "max_tokens" else "stop",
            }],
        }

    async def chat_completion(
        self,
        request: ChatCompletionRequest,
    ) -> ChatCompletionResponse:
        """Execute chat completion via free-claude-code server"""

        client = await self._get_client()

        # Plain text goes to /v1/messages, the proxy's main format: its chat format
        # fails with some models. Requests with tools keep the chat format.
        use_messages = not request.tools

        # Prepare request
        payload = {
            "model": request.model,
            "messages": self._messages_to_openai_format(request.messages),
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
            "stream": use_messages,
        }
        if use_messages:
            payload["system"] = "\n\n".join(m.content for m in request.messages if m.role == "system")
            payload["messages"] = [m for m in payload["messages"] if m["role"] != "system"]

        if request.tools:
            payload["tools"] = request.tools
        if request.tool_choice:
            payload["tool_choice"] = request.tool_choice

        # Add extra params
        payload.update(request.extra_params)

        # Execute with retries
        attempt = 0       # server and network errors
        rate_limited = 0  # 429 answers, counted apart: they need long waits
        while True:
            try:
                if use_messages:
                    data = await self._read_message(client, payload)
                else:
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
                status = e.response.status_code
                if status == 429 and rate_limited < len(RATE_LIMIT_WAITS):
                    wait = _retry_after(e.response) or RATE_LIMIT_WAITS[rate_limited]
                    wait += random.uniform(0, 5)  # so parallel requests do not return together
                    rate_limited += 1
                    logger.warning("llm_rate_limited", retry=rate_limited, wait_seconds=round(wait))
                    await asyncio.sleep(wait)
                    continue
                detail = e.response.text[:500]
                # Some models behind the proxy refuse a setting: drop it and ask again
                refused = next((field for hint, field in _REFUSABLE.items()
                                if status == 400 and hint in detail and field in payload), None)
                if refused:
                    del payload[refused]
                    logger.warning("llm_setting_dropped", setting=refused, model=request.model)
                    continue
                if status < 500 or attempt >= self.max_retries:
                    # Keep the proxy's own message: the default one does not say why
                    raise httpx.HTTPStatusError(
                        f"LLM request failed with {status}: {detail}", request=e.request, response=e.response
                    ) from e
                last_error = e
            except Exception as e:
                if attempt >= self.max_retries:
                    raise
                last_error = e

            await asyncio.sleep(2 ** attempt)  # Exponential backoff
            attempt += 1
            logger.warning("llm_retry", retry=attempt, error=type(last_error).__name__)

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