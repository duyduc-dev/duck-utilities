"""Talks to the LLM for the chat: the reply, the title, and the models on offer."""

from typing import AsyncGenerator

from src.agents.chat.prompts.system import SYSTEM_PROMPT
from src.agents.chat.prompts.title import TITLE_PROMPT
from src.llm import LLMFactory
from src.llm.types import ChatCompletionRequest, ChatMessage

_TITLE_MAX_CHARACTERS = 80
_TITLE_INPUT_MAX_CHARACTERS = 2000
_REPLY_MAX_TOKENS = 8000
_TITLE_MAX_TOKENS = 40


class ChatReplyService:
    """Call from outside: stream, title, models. Nothing is stored here."""

    def __init__(self, llm: LLMFactory):
        self.llm = llm

    async def stream(
        self, messages: list[dict], model_id: str | None
    ) -> AsyncGenerator[dict, None]:
        """Gives {"text": piece} for each piece of the reply, then {"finish_reason": ...}.

        Raises ValueError when `model_id` is not in the catalog.
        """
        info = await self.llm.catalog.resolve(model_id)
        provider = await self.llm.get(info=info)

        request = ChatCompletionRequest(
            model=info.name,
            messages=[
                ChatMessage(role="system", content=SYSTEM_PROMPT),
                *(ChatMessage(role=m["role"], content=m["content"]) for m in messages),
            ],
            max_tokens=_REPLY_MAX_TOKENS,
        )
        async for item in provider.stream_text(request):
            yield item

    async def title(self, first_message: str, model_id: str | None) -> str:
        """A short title for a conversation that starts with `first_message`."""
        info = await self.llm.catalog.resolve(model_id)
        provider = await self.llm.get(info=info)

        request = ChatCompletionRequest(
            model=info.name,
            messages=[
                ChatMessage(role="system", content=TITLE_PROMPT),
                ChatMessage(role="user", content=first_message[:_TITLE_INPUT_MAX_CHARACTERS]),
            ],
            max_tokens=_TITLE_MAX_TOKENS,
        )
        response = await provider.chat_completion(request)
        text = response.choices[0]["message"]["content"] if response.choices else ""

        # the first line only, without the quotes some models add
        lines = text.strip().splitlines()
        title = lines[0].strip().strip("\"'“”‘’`*#").strip().rstrip(".") if lines else ""
        return title[:_TITLE_MAX_CHARACTERS].strip()

    async def models(self) -> dict:
        """The models of the catalog. The first one is the agent's default."""
        models = await self.llm.catalog.models()
        default_id = models[0].id if models else None
        return {
            "default_id": default_id,
            "models": [
                {
                    "id": m.id,
                    "name": m.name,
                    "display_name": m.display_name or m.name,
                    "provider": m.provider,
                    "is_default": m.id == default_id,
                }
                for m in models
            ],
        }
