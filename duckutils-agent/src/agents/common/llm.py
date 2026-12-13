"""The chat model for agents that let the model call tools."""

from langchain_anthropic import ChatAnthropic
from langchain_core.language_models.chat_models import BaseChatModel

from src.core.config import Settings


def get_llm(
    settings: Settings,
    model: str | None = None,
    *,
    thinking: bool = False,
) -> BaseChatModel:
    """`model` or DEFAULT_MODEL through the free-claude-code proxy, which speaks the Anthropic API.

    `thinking` lets the model reason before it answers: for as many tokens as
    CHAT_THINKING_BUDGET_TOKENS (nothing happens when that is 0), or, for a Claude 5 model, at the
    effort CHAT_THINKING_EFFORT.
    """
    name = model or settings.default_model

    # Claude 5 models think adaptively and refuse a token budget: they take an effort level instead
    is_claude = name.startswith("claude-")
    budget = settings.chat_thinking_budget_tokens if thinking and not is_claude else 0

    # the answer needs room on top of the thinking; with thinking the API takes no temperature
    thinking_options: dict = {}
    if budget:
        thinking_options = {"thinking": {"type": "enabled", "budget_tokens": budget}}
    elif thinking and is_claude and settings.chat_thinking_effort:
        thinking_options = {"effort": settings.chat_thinking_effort}
    return ChatAnthropic(
        model=model or settings.default_model,
        base_url=settings.free_claude_code_base_url,
        api_key=settings.free_claude_code_api_key,
        default_headers={"Authorization": f"Bearer {settings.free_claude_code_api_key}"},
        timeout=settings.free_claude_code_timeout_seconds,
        stream_chunk_timeout=settings.free_claude_code_stream_chunk_timeout_seconds,
        max_retries=0,  # src/agents/common/retry.py retries: two layers would multiply the waits
        max_tokens=settings.chat_max_output_tokens + budget,
        streaming=True,
        **thinking_options,
    )


def message_text(content) -> str:
    """Extract text from a plain string or provider content blocks."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        # a streamed reply that also has a thinking block comes as a list of plain strings and blocks
        return "".join(
            block
            if isinstance(block, str)
            else block.get("text", "")
            for block in content
            if isinstance(block, str)
            or (isinstance(block, dict) and isinstance(block.get("text"), str))
        )
    return ""


def thinking_text(content) -> str:
    """The reasoning in provider content blocks (empty for a plain string or for text blocks)."""
    if not isinstance(content, list):
        return ""
    return "".join(
        block.get("thinking", "")
        for block in content
        if isinstance(block, dict)
        and block.get("type") == "thinking"
        and isinstance(block.get("thinking"), str)
    )
