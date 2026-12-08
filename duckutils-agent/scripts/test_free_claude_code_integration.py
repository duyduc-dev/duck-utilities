#!/usr/bin/env python
"""Test free-claude-code integration with the agent"""

import asyncio
import os
import sys

# Add src to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from src.llm.providers.free_claude_code import (
    FreeClaudeCodeProvider,
    create_free_claude_code_provider,
)
from src.llm.types import ChatCompletionRequest, ChatMessage, ModelConfig, ModelProvider
from src.core.config import get_settings


async def test_provider():
    """Test the free-claude-code provider"""
    settings = get_settings()

    print("Testing Free Claude Code Provider")
    print("=" * 50)
    print(f"Base URL: {settings.free_claude_code_base_url}")
    print(f"Model: {settings.free_claude_code_model}")
    print(f"API Key: {settings.free_claude_code_api_key}")
    print()

    # Create provider using factory
    provider = create_free_claude_code_provider()

    try:
        # Test list models
        print("1. Testing list_models()...")
        models = await provider.list_models()
        print(f"   Available models: {len(models)}")
        for model in models[:5]:
            print(f"   - {model.get('id', 'unknown')}")
        if len(models) > 5:
            print(f"   ... and {len(models) - 5} more")
        print()

        # Test chat completion
        print("2. Testing chat_completion()...")
        request = ChatCompletionRequest(
            model=settings.free_claude_code_model,
            messages=[
                ChatMessage(
                    role="system",
                    content="You are a helpful assistant.",
                ),
                ChatMessage(
                    role="user",
                    content="Say hello in one sentence.",
                ),
            ],
            temperature=0.7,
            max_tokens=100,
        )

        response = await provider.chat_completion(request)
        print(f"   Response ID: {response.id}")
        print(f"   Model: {response.model}")
        print(f"   Content: {response.choices[0]['message']['content']}")
        if response.usage:
            print(f"   Usage: {response.usage}")
        print()

        # Test streaming
        print("3. Testing chat_completion_stream()...")
        stream_request = ChatCompletionRequest(
            model=settings.free_claude_code_model,
            messages=[
                ChatMessage(
                    role="user",
                    content="Count from 1 to 5",
                ),
            ],
            temperature=0.7,
            max_tokens=50,
        )

        print("   Streaming response:")
        full_content = ""
        async for chunk in provider.chat_completion_stream(stream_request):
            if chunk.get("choices") and chunk["choices"][0].get("delta", {}).get("content"):
                content = chunk["choices"][0]["delta"]["content"]
                full_content += content
                print(content, end="", flush=True)
        print()
        print(f"   Full content: {full_content}")
        print()

        print("✓ All tests passed!")

    except Exception as e:
        print(f"✗ Test failed: {e}")
        import traceback

        traceback.print_exc()
        return False
    finally:
        await provider.close()

    return True


async def test_factory():
    """Test the factory function with custom config"""
    print("Testing Factory Function")
    print("=" * 50)

    config = ModelConfig(
        provider=ModelProvider.FREE_CLAUDE_CODE,
        model="claude-3-5-sonnet-20241022",
        base_url="http://localhost:8082",
        api_key="test-key",
    )

    provider = create_free_claude_code_provider(config)
    print(f"Provider created: {type(provider).__name__}")
    print(f"Config model: {provider.config.model}")
    print(f"Config base_url: {provider.config.base_url}")
    print()


if __name__ == "__main__":
    asyncio.run(test_factory())
    asyncio.run(test_provider())
