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
    ContentPart,
    ImagePart,
    content_text,
    ChatCompletionResponse,
    ModelConfig,
    ModelProvider,
)
from ..usage import record_usage
from .base import BaseLLMProvider


logger = get_logger(__name__)

# Seconds to wait after each 429, when the server does not say how long
RATE_LIMIT_WAITS = (15, 30, 60, 60, 120)

# Words in a 400 error -> the request field to leave out
_REFUSABLE = {
    "max_output_tokens": "max_tokens",
    "max_tokens": "max_tokens",
    "temperature": "temperature",
}


def _content(content: str | List[ContentPart], *, anthropic: bool) -> str | List[Dict[str, Any]]:
    """A message content in the format of the endpoint: a string stays a string.

    /v1/messages takes Anthropic image blocks; /v1/chat/completions takes image_url data URLs.
    """
    if isinstance(content, str):
        return content
    parts: List[Dict[str, Any]] = []
    for part in content:
        if not isinstance(part, ImagePart):
            parts.append({"type": "text", "text": part.text})
        elif anthropic:
            parts.append(
                {
                    "type": "image",
                    "source": {"type": "base64", "media_type": part.media_type, "data": part.data},
                }
            )
        else:
            url = f"data:{part.media_type};base64,{part.data}"
            parts.append({"type": "image_url", "image_url": {"url": url}})
    return parts


def _retry_after(response: httpx.Response) -> float | None:
    try:
        return min(float(response.headers["retry-after"]), 300)
    except (KeyError, ValueError):
        return None


def _record(usage: Dict[str, Any]) -> None:
    """Count one call from the `usage` of either endpoint."""
    record_usage(
        sum(
            usage.get(key) or 0
            for key in (
                "input_tokens",
                "cache_creation_input_tokens",
                "cache_read_input_tokens",
                "prompt_tokens",
            )
        ),
        usage.get("output_tokens") or usage.get("completion_tokens") or 0,
    )


def _refused_setting(status: int, detail: str, payload: Dict[str, Any]) -> str | None:
    """The request field a 400 error says the model refuses, if it is in the payload."""
    if status != 400:
        return None
    return next(
        (field for hint, field in _REFUSABLE.items() if hint in detail and field in payload),
        None,
    )


class FreeClaudeCodeProvider(BaseLLMProvider):
    """Provider that uses the local free-claude-code server"""

    def __init__(self, config: ModelConfig):
        super().__init__(config)
        self.settings = get_settings()
        self.base_url = (
            config.base_url or self.settings.free_claude_code_base_url or "http://localhost:8082"
        )
        self.api_key = (
            config.api_key or self.settings.free_claude_code_api_key or "free-claude-code"
        )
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

    def _payload(
        self, request: ChatCompletionRequest, *, stream: bool, separate_system: bool = False
    ) -> Dict[str, Any]:
        """The request body. `separate_system` is the /v1/messages way of sending system text."""
        payload = {
            "model": request.model,
            "messages": [
                {
                    "role": msg.role,
                    "content": _content(msg.content, anthropic=separate_system),
                }
                for msg in request.messages
            ],
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
            "stream": stream,
        }

        if separate_system:
            payload["system"] = "\n\n".join(
                content_text(m.content) for m in request.messages if m.role == "system"
            )
            payload["messages"] = [m for m in payload["messages"] if m["role"] != "system"]

        if request.tools:
            payload["tools"] = request.tools
        if request.tool_choice:
            payload["tool_choice"] = request.tool_choice
        payload.update(request.extra_params)
        return payload

    async def _message_events(
        self, client: httpx.AsyncClient, payload: Dict[str, Any]
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Call /v1/messages and give the streamed events one by one"""
        usage: Dict[str, Any] = {}
        try:
            async with client.stream("POST", "/v1/messages", json=payload) as response:
                if response.is_error:
                    await response.aread()  # so the error message can be read
                    response.raise_for_status()
                async for line in response.aiter_lines():
                    if line.startswith("data:"):
                        event = json.loads(line[5:])
                        reported = event.get("usage") or (event.get("message") or {}).get("usage") or {}
                        usage.update({key: value for key, value in reported.items() if value})
                        yield event
        finally:  # a stream that broke off has used its tokens too
            _record(usage)

    async def _read_message(
        self, client: httpx.AsyncClient, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Call /v1/messages and collect the streamed text into a chat-style answer"""
        text: List[str] = []
        stop_reason = None
        finished = False
        async for event in self._message_events(client, payload):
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
            "choices": [
                {
                    "index": 0,
                    "message": {
                        "role": "assistant",
                        "content": "".join(text),
                    },
                    "finish_reason": "length" if stop_reason == "max_tokens" else "stop",
                }
            ],
        }

    async def stream_text(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncGenerator[Dict[str, str], None]:
        """Stream a plain-text answer through /v1/messages.

        Gives {"text": piece} for each piece, then {"finish_reason": "stop" | "length"}.
        Raises if the server refuses or the stream breaks. There are no retries once text
        has started, because the caller has already used the pieces.
        """
        client = await self._get_client()
        payload = self._payload(request, stream=True, separate_system=True)

        while True:
            try:
                finish_reason = None
                finished = False
                async for event in self._message_events(client, payload):
                    kind = event.get("type")
                    if kind == "content_block_delta" and event["delta"].get("type") == "text_delta":
                        yield {"text": event["delta"]["text"]}
                    elif kind == "message_delta":
                        stop_reason = event["delta"].get("stop_reason")
                        finish_reason = "length" if stop_reason == "max_tokens" else "stop"
                    elif kind == "message_stop":
                        finished = True
                    elif kind == "error":
                        raise RuntimeError(f"LLM stream failed: {event.get('error')}")
                if not finished:
                    raise RuntimeError("LLM stream ended before the answer was complete")
                yield {"finish_reason": finish_reason or "stop"}
                return

            except httpx.HTTPStatusError as e:
                detail = e.response.text[:500]
                refused = _refused_setting(e.response.status_code, detail, payload)
                if refused:
                    del payload[refused]
                    logger.warning("llm_setting_dropped", setting=refused, model=request.model)
                    continue
                raise httpx.HTTPStatusError(
                    f"LLM request failed with {e.response.status_code}: {detail}",
                    request=e.request,
                    response=e.response,
                ) from e

    async def chat_completion(
        self,
        request: ChatCompletionRequest,
    ) -> ChatCompletionResponse:
        """Execute chat completion via free-claude-code server"""

        client = await self._get_client()

        # Plain text goes to /v1/messages, the proxy's main format: its chat format
        # fails with some models. Requests with tools keep the chat format.
        use_messages = not request.tools

        payload = self._payload(request, stream=use_messages, separate_system=use_messages)

        # Execute with retries
        attempt = 0  # server and network errors
        rate_limited = 0  # 429 answers, counted apart: they need long waits
        while True:
            try:
                if use_messages:
                    data = await self._read_message(client, payload)
                else:
                    response = await client.post("/v1/chat/completions", json=payload)
                    response.raise_for_status()
                    data = response.json()
                    _record(data.get("usage") or {})

                # leave out nested details such as completion_tokens_details
                usage = data.get("usage")
                if usage:
                    usage = {k: v for k, v in usage.items() if not isinstance(v, dict)} or None

                return ChatCompletionResponse(
                    id=data.get("id", f"chatcmpl-{uuid.uuid4().hex[:8]}"),
                    model=data.get("model", request.model),
                    choices=data.get("choices", []),
                    usage=usage,
                    created=data.get("created", int(asyncio.get_event_loop().time())),
                )

            except httpx.HTTPStatusError as e:
                status = e.response.status_code

                # rate limited: wait, then ask again
                if status == 429 and rate_limited < len(RATE_LIMIT_WAITS):
                    wait = _retry_after(e.response) or RATE_LIMIT_WAITS[rate_limited]
                    wait += random.uniform(0, 5)  # so parallel requests do not return together
                    rate_limited += 1
                    logger.warning("llm_rate_limited", retry=rate_limited, wait_seconds=round(wait))
                    await asyncio.sleep(wait)
                    continue

                detail = e.response.text[:500]
                # Some models behind the proxy refuse a setting: drop it and ask again
                refused = _refused_setting(status, detail, payload)
                if refused:
                    del payload[refused]
                    logger.warning("llm_setting_dropped", setting=refused, model=request.model)
                    continue

                # nothing left to try
                if status < 500 or attempt >= self.max_retries:
                    # Keep the proxy's own message: the default one does not say why
                    raise httpx.HTTPStatusError(
                        f"LLM request failed with {status}: {detail}",
                        request=e.request,
                        response=e.response,
                    ) from e
                last_error = e
            except Exception as e:
                if attempt >= self.max_retries:
                    raise
                last_error = e

            await asyncio.sleep(2**attempt)  # Exponential backoff
            attempt += 1
            logger.warning("llm_retry", retry=attempt, error=type(last_error).__name__)

    async def chat_completion_stream(
        self,
        request: ChatCompletionRequest,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Stream chat completion via free-claude-code server"""

        client = await self._get_client()

        payload = self._payload(request, stream=True)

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


def create_free_claude_code_provider(
    config: Optional[ModelConfig] = None,
) -> FreeClaudeCodeProvider:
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
