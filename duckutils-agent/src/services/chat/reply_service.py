"""Talks to the LLM for the chat: the reply, the title, and the models on offer."""

from typing import AsyncGenerator

from src.agents.chat.prompts.system import SYSTEM_PROMPT
from src.agents.chat.prompts.title import TITLE_PROMPT
from src.llm import LLMFactory
from src.llm.types import ChatCompletionRequest, ChatMessage
from src.services.chat.attachment_reader import ChatAttachmentReader

_TITLE_MAX_CHARACTERS = 80
_TITLE_INPUT_MAX_CHARACTERS = 2000
_REPLY_MAX_TOKENS = 8000
# room for a reasoning model to think before it writes the few words of the title
_TITLE_MAX_TOKENS = 1000


class ChatReplyService:
    """Call from outside: stream, title, models. Nothing is stored here."""

    def __init__(self, llm: LLMFactory, attachments: ChatAttachmentReader | None = None):
        self.llm = llm
        self.attachments = attachments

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
            messages=await self._messages(messages),
            max_tokens=_REPLY_MAX_TOKENS,
        )
        async for item in provider.stream_text(request):
            yield item

    async def _messages(self, turns: list[dict]) -> list[ChatMessage]:
        if self.attachments:  # reads the attached files; without it they are left out
            return await self.attachments.messages(turns, SYSTEM_PROMPT)
        return [
            ChatMessage(role="system", content=SYSTEM_PROMPT),
            *(ChatMessage(role=m["role"], content=m["content"]) for m in turns),
        ]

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
        message = response.choices[0].get("message") or {} if response.choices else {}
        # a reasoning model can leave the content empty: use its reasoning if the provider shows it
        text = message.get("content") or message.get("reasoning_content") or message.get("reasoning") or ""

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
