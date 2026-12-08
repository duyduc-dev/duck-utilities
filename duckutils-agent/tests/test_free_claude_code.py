"""Tests for free-claude-code provider"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from src.llm.providers.free_claude_code import (
    FreeClaudeCodeProvider,
    create_free_claude_code_provider,
)
from src.llm.types import ChatCompletionRequest, ChatMessage, ModelConfig, ModelProvider


class TestFreeClaudeCodeProvider:
    """Tests for FreeClaudeCodeProvider"""

    @pytest.fixture
    def mock_config(self):
        return ModelConfig(
            provider=ModelProvider.FREE_CLAUDE_CODE,
            model="claude-3-5-sonnet-20241022",
            base_url="http://localhost:8082",
            api_key="test-key",
            timeout_seconds=30,
            max_retries=3,
        )

    @pytest.fixture
    def provider(self, mock_config):
        return FreeClaudeCodeProvider(mock_config)

    @pytest.mark.asyncio
    async def test_chat_completion_success(self, provider):
        """Test successful chat completion"""
        mock_response = {
            "id": "chatcmpl-test123",
            "model": "claude-3-5-sonnet-20241022",
            "choices": [
                {
                    "index": 0,
                    "message": {
                        "role": "assistant",
                        "content": "Hello! How can I help you?",
                    },
                    "finish_reason": "stop",
                }
            ],
            "usage": {
                "prompt_tokens": 10,
                "completion_tokens": 5,
                "total_tokens": 15,
            },
            "created": 1234567890,
        }

        with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
            mock_post.return_value = MagicMock(
                status_code=200,
                json=MagicMock(return_value=mock_response),
                raise_for_status=MagicMock(),
            )

            request = ChatCompletionRequest(
                model="claude-3-5-sonnet-20241022",
                messages=[
                    ChatMessage(
                        role="user",
                        content="Hello",
                    )
                ],
                temperature=0.7,
                max_tokens=100,
                # with tools the provider uses the mocked `post`, not the stream
                tools=[
                    {
                        "type": "function",
                        "function": {"name": "noop"},
                    }
                ],
            )

            response = await provider.chat_completion(request)

            assert response.id == "chatcmpl-test123"
            assert response.model == "claude-3-5-sonnet-20241022"
            assert len(response.choices) == 1
            assert response.choices[0]["message"]["content"] == "Hello! How can I help you?"

    @pytest.mark.asyncio
    async def test_chat_completion_retry_on_500(self, provider):
        """Test retry on 500 error"""
        mock_response = {
            "id": "chatcmpl-test123",
            "model": "claude-3-5-sonnet-20241022",
            "choices": [
                {
                    "index": 0,
                    "message": {
                        "role": "assistant",
                        "content": "Hello!",
                    },
                    "finish_reason": "stop",
                }
            ],
            "usage": {
                "prompt_tokens": 10,
                "completion_tokens": 5,
                "total_tokens": 15,
            },
            "created": 1234567890,
        }

        with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
            # First call fails with 500, second succeeds
            mock_post.side_effect = [
                MagicMock(
                    status_code=500,
                    text="Internal Server Error",
                    raise_for_status=MagicMock(side_effect=Exception("500 Error")),
                ),
                MagicMock(
                    status_code=200,
                    json=MagicMock(return_value=mock_response),
                    raise_for_status=MagicMock(),
                ),
            ]

            request = ChatCompletionRequest(
                model="claude-3-5-sonnet-20241022",
                messages=[
                    ChatMessage(
                        role="user",
                        content="Hello",
                    )
                ],
                temperature=0.7,
                max_tokens=100,
                # with tools the provider uses the mocked `post`, not the stream
                tools=[
                    {
                        "type": "function",
                        "function": {"name": "noop"},
                    }
                ],
            )

            response = await provider.chat_completion(request)

            assert response.id == "chatcmpl-test123"
            assert mock_post.call_count == 2

    @pytest.mark.asyncio
    async def test_list_models(self, provider):
        """Test listing models"""
        mock_response = {
            "data": [
                {
                    "id": "claude-3-5-sonnet-20241022",
                    "object": "model",
                    "owned_by": "anthropic",
                },
                {
                    "id": "gpt-4o",
                    "object": "model",
                    "owned_by": "openai",
                },
            ]
        }

        with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
            mock_get.return_value = MagicMock(
                status_code=200,
                json=MagicMock(return_value=mock_response),
                raise_for_status=MagicMock(),
            )

            models = await provider.list_models()

            assert len(models) == 2
            assert models[0]["id"] == "claude-3-5-sonnet-20241022"
            assert models[1]["id"] == "gpt-4o"

    def test_create_provider(self):
        """Test factory function"""
        provider = create_free_claude_code_provider()
        assert isinstance(provider, FreeClaudeCodeProvider)
        assert provider.config.provider == ModelProvider.FREE_CLAUDE_CODE


class TestFreeClaudeCodeProviderIntegration:
    """Integration tests (require running free-claude-code server)"""

    @pytest.mark.integration
    @pytest.mark.asyncio
    async def test_real_server_connection(self):
        """Test connection to real free-claude-code server"""
        import os

        # Only run if server is available
        base_url = os.getenv("FREE_CLAUDE_CODE_BASE_URL", "http://localhost:8082")

        from src.llm.types import ModelConfig, ModelProvider

        provider = FreeClaudeCodeProvider(
            ModelConfig(
                provider=ModelProvider.FREE_CLAUDE_CODE,
                model="claude-3-5-sonnet-20241022",
                base_url=base_url,
                api_key="free-claude-code",
            )
        )

        try:
            models = await provider.list_models()
            assert isinstance(models, list)
            print(f"Available models: {[m.get('id') for m in models]}")
        finally:
            await provider.close()
