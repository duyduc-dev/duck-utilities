"""The chat model for agents that let the model call tools."""

from langchain_anthropic import ChatAnthropic
from langchain_core.language_models.chat_models import BaseChatModel

from src.core.config import Settings


_CACHE_CONTROL = {"type": "ephemeral"}
# a block of these types cannot carry cache_control
_UNCACHEABLE_BLOCKS = ("thinking", "redacted_thinking")


def add_cache_breakpoints(payload: dict) -> dict:
    """Mark the request for Anthropic prompt caching, in place: at most 3 of the 4 breakpoints.

    The request is read in the order tools, system, messages. The breakpoints are on the last tool
    and on the system prompt (together: the fixed prefix), and on the last block of the last message,
    which moves forward in each round of the tool loop because each request is built from scratch.
    """
    # the last tool definition
    tools = payload.get("tools")
    if tools:
        tools[-1]["cache_control"] = dict(_CACHE_CONTROL)

    # the system prompt, as blocks
    system = payload.get("system")
    if isinstance(system, str) and system:
        payload["system"] = [{"type": "text", "text": system}]
    system_blocks = payload.get("system")
    if isinstance(system_blocks, list) and system_blocks:
        system_blocks[-1]["cache_control"] = dict(_CACHE_CONTROL)

    # the last block of the last message
    messages = payload.get("messages") or []
    if messages:
        last = messages[-1]
        if isinstance(last.get("content"), str) and last["content"]:
            last["content"] = [{"type": "text", "text": last["content"]}]
        blocks = last.get("content")
        if isinstance(blocks, list) and blocks:
            block = blocks[-1]
            is_empty_text = block.get("type") == "text" and not block.get("text")
            if block.get("type") not in _UNCACHEABLE_BLOCKS and not is_empty_text:
                block["cache_control"] = dict(_CACHE_CONTROL)

    return payload


class CachedChatAnthropic(ChatAnthropic):
    """ChatAnthropic whose requests carry the cache breakpoints of `add_cache_breakpoints`."""

    def _get_request_payload(self, input_, *, stop=None, **kwargs) -> dict:
        payload = super()._get_request_payload(input_, stop=stop, **kwargs)

        return add_cache_breakpoints(payload)


def get_llm(
    settings: Settings,
    model: str | None = None,
    *,
    thinking: bool = False,
    prompt_cache: bool = False,
) -> BaseChatModel:
    """`model` or DEFAULT_MODEL through the free-claude-code proxy, which speaks the Anthropic API.

    `thinking` lets the model reason before it answers: for as many tokens as
    CHAT_THINKING_BUDGET_TOKENS (nothing happens when that is 0), or, for a Claude 5 model, at the
    effort CHAT_THINKING_EFFORT.

    `prompt_cache` marks each request for Anthropic prompt caching (the feature flag prompt_cache,
    read for each run by the caller).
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
    chat_class = CachedChatAnthropic if prompt_cache else ChatAnthropic
    return chat_class(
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
