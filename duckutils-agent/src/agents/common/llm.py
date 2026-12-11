"""The chat model for agents that let the model call tools."""

from langchain_anthropic import ChatAnthropic
from langchain_core.language_models.chat_models import BaseChatModel

from src.core.config import Settings


def get_llm(settings: Settings, model: str | None = None) -> BaseChatModel:
    """`model` or DEFAULT_MODEL through the free-claude-code proxy, which speaks the Anthropic API."""
    # No temperature: some models behind the proxy refuse it
    return ChatAnthropic(
        model=model or settings.default_model,
        base_url=settings.free_claude_code_base_url,
        api_key=settings.free_claude_code_api_key,
        default_headers={"Authorization": f"Bearer {settings.free_claude_code_api_key}"},
        timeout=settings.free_claude_code_timeout_seconds,
        max_retries=settings.free_claude_code_max_retries,
        max_tokens=8000,
        streaming=True,
    )


def message_text(content) -> str:
    """Extract text from a plain string or provider content blocks."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            block.get("text", "")
            for block in content
            if isinstance(block, dict) and isinstance(block.get("text"), str)
        )
    return ""
