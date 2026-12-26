"""Talks to the LLM for the chat: the reply, the title, and the models on offer."""

import asyncio
import re
import uuid
from pathlib import Path
from typing import AsyncGenerator

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig

from src.agents.chat.prompts.memory import build_memory_context
from src.agents.chat.prompts.system import current_system_prompt, prefix_tool_names
from src.agents.chat.prompts.title import TITLE_PROMPT
from src.agents.common.llm import get_llm
from src.agents.common.progress import get_emit
from src.agents.common.tool_loop import run_tool_loop
from src.core.config import Settings
from src.core.events import EventType
from src.core.feature_flags import FeatureFlag
from src.llm import LLMFactory
from src.llm.claude_agent_models import CLAUDE_AGENT_MODELS, claude_agent_model
from src.llm.types import ChatCompletionRequest, ChatMessage, ImagePart
from src.core.logging import get_logger
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.chat.browser_requests import BrowserRequests
from src.tools.browser.chat_browser import compact_tabs
from src.services.chat.chat_tools import MCP_TOOL_PREFIX, ActiveRun, ChatRunContext, ChatToolBuilder
from src.services.chat.easter_egg import girlfriend_answer
from src.services.chat.reply_draft import ReplyDraft
from src.services.chat.review_service import ChatReviewService
from src.services.chat.claude_errors import ClaudeFallback
from src.services.chat.claude_headless_chat_service import ClaudeHeadlessChatService
from src.services.feature_flag_service import FeatureFlagService
from src.services.file_content_service import APP_ROOT, FileContentService

logger = get_logger(__name__)

_TITLE_MAX_CHARACTERS = 80
_TITLE_MODEL_ID = "duckutils-haiku"  # Duck Mini, the smallest tier of the catalog
_TITLE_INPUT_MAX_CHARACTERS = 2000
_REPLY_MAX_TOKENS = 8000
# the reviewer is worth a second model call for a long answer, maths, code or tool results
_REVIEW_LONG_CHARACTERS = 1500
_MATHS_OR_CODE = re.compile(r"\\\(|\\\[|\$\$|```")
# room for a reasoning model to think before it writes the few words of the title
_TITLE_MAX_TOKENS = 1000


def with_memory(system_prompt: str, memory: dict | None) -> str:
    """The prompt with what is remembered about the user at its end, when there is something."""
    context = build_memory_context(memory)
    return f"{system_prompt}\n\n{context}" if context else system_prompt


def to_langchain_messages(chat_messages: list[ChatMessage]) -> list[BaseMessage]:
    messages: list[BaseMessage] = []
    for message in chat_messages:
        if isinstance(message.content, str):
            content = message.content
        else:
            content = [
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": part.media_type,
                        "data": part.data,
                    },
                }
                if isinstance(part, ImagePart)
                else {"type": "text", "text": part.text}
                for part in message.content
            ]
        message_class = {"system": SystemMessage, "assistant": AIMessage}.get(
            message.role, HumanMessage
        )
        messages.append(message_class(content=content))
    return messages


_TABS_TIMEOUT_SECONDS = 8  # the tab list before the first model call: short, a failure is ignored


class ChatReplyService:
    """Call from outside: stream, answer_with_tools, title, models. Nothing is stored here."""

    def __init__(
        self,
        llm: LLMFactory,
        attachments: ChatAttachmentReader | None = None,
        settings: Settings | None = None,
        flags: FeatureFlagService | None = None,
        claude: ClaudeHeadlessChatService | None = None,
    ):
        self.llm = llm
        self.attachments = attachments
        self.settings = settings
        self.flags = flags or (FeatureFlagService(settings) if settings else None)
        # given by the app, because the MCP server finds the run of a message in the same object;
        # without it there are no Claude agent models
        self.claude = claude
        self.tool_names = settings.chat_tool_names if settings else []
        self.tool_builder = (
            ChatToolBuilder(settings, self.tool_names, attachments) if settings else None
        )

    async def answer_easter_egg(
        self,
        turns: list[dict],
        *,
        config: RunnableConfig,
        step_id: str,
    ) -> str | None:
        """Her name and her photo, when the last message asks who Duc's girlfriend is.

        Returns None for any other message. The photo is not in git: when the file is missing or
        cannot be saved, the reply is the name alone.
        """
        last = turns[-1] if turns else {}
        answer = girlfriend_answer(last.get("content", "")) if last.get("role") == "user" else None
        if answer is None:
            return None

        emit = get_emit(config)
        emit(EventType.TOKEN, step_id=step_id, text=answer)

        image_path = Path(self.settings.easter_egg_image_path).expanduser()
        if not image_path.is_absolute():
            image_path = APP_ROOT / image_path

        try:
            content = await asyncio.to_thread(image_path.read_bytes)
            path = f"{uuid.uuid4()}.jpg"
            await FileContentService(self.settings).upload(
                content,
                bucket="chat-attachments",
                name=path,
                content_type="image/jpeg",
            )
        except Exception as exc:
            logger.warning("easter_egg_image_missing", error=type(exc).__name__)
            return answer

        emit(
            EventType.FILE_READY,
            step_id=step_id,
            file_name="san.jpg",
            path=path,
            content_type="image/jpeg",
        )
        return answer

    async def answer_with_tools(
        self,
        turns: list[dict],
        model_id: str | None,
        *,
        config: RunnableConfig,
        step_id: str,
        run_id: str | None = None,
        artifacts: dict | None = None,
        memory: dict | None = None,
        browser: BrowserRequests | None = None,
        user_id: str | None = None,
        conversation_id: str | None = None,
    ) -> str | None:
        """Let the model call tools while it answers; returns the final text.

        The text and the tool calls reach the client as events through `config`. Returns None
        when this model or this request has no tools: the caller then uses `stream`.
        `artifacts` are the documents of the conversation: the model may read and edit them.
        `memory` is what is remembered about the user; with it the model may read and change the documents.
        `conversation_id` is the id the caller gives the conversation; the Claude agent route needs it.
        `browser` is given only when the caller has the browser extension: the model may then control
        a tab of the user's own browser, for the user `user_id`.
        """
        # the Claude agent route: a Claude agent answers, when the user picked a Claude agent model.
        # When it cannot, the default model answers, and the reply starts with a note saying so
        agent_model = claude_agent_model(model_id)
        if agent_model is not None:
            emit = get_emit(config)
            if not await self.flags.is_enabled(FeatureFlag.CLAUDE_AGENT, user_id):
                reason = "the Claude agents are switched off"
            elif not conversation_id:
                reason = "this conversation has no id yet"
            elif self.claude is None or not await self.claude.is_available():
                reason = "Claude is not set up on this server"
            else:
                try:
                    # the Claude agent has the tools of the chat, through the MCP server
                    info = await self.llm.catalog.resolve(model_id)
                    built = self.tool_builder.build(
                        ChatRunContext(
                            config=config,
                            step_id=step_id,
                            turns=turns,
                            run_id=run_id,
                            user_id=user_id,
                            conversation_id=conversation_id,
                            artifacts=artifacts,
                            memory=memory,
                            browser=browser,
                            browser_on=await self.flags.is_enabled(
                                FeatureFlag.BROWSER_TOOLS, user_id
                            ),
                            model_name=info.name,
                        )
                    )
                    run = ActiveRun(
                        built=built,
                        step_id=step_id,
                        system_prompt=self._system_prompt(
                            built.tools,
                            built.extra_prompts,
                            memory,
                            tool_prefix=MCP_TOOL_PREFIX,
                        ),
                    )
                    # the text streams to the client as Claude writes it
                    text = await self.claude.answer(
                        conversation_id,
                        turns[-1]["content"],
                        agent_model.alias,
                        emit,
                        step_id,
                        run,
                        history=turns[:-1],
                        # only the new message's files: the agent cannot see the older ones
                        attachments=turns[-1].get("attachments") or [],
                    )
                except ClaudeFallback as error:
                    logger.warning("claude_agent_fallback", error=str(error)[:200])
                    reason = error.reason
                else:
                    return text

            logger.warning("claude_agent_model_not_used", model=model_id, reason=reason)
            note = (
                f"The Claude agent is not available right now ({reason}), "
                "so the default model answered."
            )
            emit(EventType.TOKEN, step_id=step_id, text=f"{note}\n\n")

        info = await self.llm.catalog.resolve(model_id)
        can_call_tools = info.provider == "free_claude_code" and info.supports_tools

        # the tools of this run, and what they add to the prompt (see chat_tools.py)
        # read for each run, so the admin page switches it without a deploy
        prompt_cache = await self.flags.is_enabled(FeatureFlag.PROMPT_CACHE, user_id)
        run_context = ChatRunContext(
            config=config,
            step_id=step_id,
            turns=turns,
            run_id=run_id,
            user_id=user_id,
            conversation_id=conversation_id,
            artifacts=artifacts,
            memory=memory,
            browser=browser,
            browser_on=await self.flags.is_enabled(FeatureFlag.BROWSER_TOOLS, user_id),
            can_call_tools=can_call_tools,
            model_name=info.name,
            prompt_cache=prompt_cache,
        )
        built = self.tool_builder.build(run_context)
        tools = built.tools
        extra_prompts = built.extra_prompts
        config = built.config

        logger.debug(
            "chat_run_tools",
            run_id=run_id,
            tools=[tool.name for tool in tools],
            can_call_tools=can_call_tools,
            browser_connected=browser is not None,
        )
        if not can_call_tools or not tools:
            return None

        # the open tabs come with the prompt, after everything the cache holds, so the
        # model needs no round of browser_tabs. A browser that does not answer is not waited for
        has_tabs_tool = any(tool.name == "browser_tabs" for tool in tools)
        tab_context = ""
        if has_tabs_tool and browser is not None and run_id and user_id:
            try:
                answer = await browser.request(
                    run_id,
                    user_id,
                    get_emit(config),
                    "tabs",
                    _TABS_TIMEOUT_SECONDS,
                )
                tabs = compact_tabs(answer.get("tabs") or [])
                if tabs:
                    tab_context = f"<open_tabs>\nThe tabs open in the user's browser now:\n{tabs}\n</open_tabs>"
            except Exception as exc:
                logger.debug("browser_tabs_not_read", error=str(exc)[:200])

        system_prompt = self._system_prompt(tools, extra_prompts, memory, volatile=tab_context)

        # the same messages as `stream`, in the format of LangChain
        can_read_more = any(tool.name == "read_attachment" for tool in tools)
        messages = to_langchain_messages(await self._messages(turns, can_read_more, system_prompt))

        async def run(thinking: bool) -> str:
            return await run_tool_loop(
                get_llm(
                    self.settings,
                    model=info.name,
                    thinking=thinking,
                    prompt_cache=prompt_cache,
                ),
                messages,
                tools,
                config=config,
                step_id=step_id,
                max_iterations=self.settings.chat_max_tool_rounds,
                sees_images=info.supports_vision,
            )

        if not self.settings.chat_thinking_budget_tokens:
            return await run(thinking=False)

        try:
            return await run(thinking=True)
        except Exception as exc:
            # a model behind the proxy that does not take the thinking setting: answer without it
            if "thinking" not in str(exc).lower():
                raise
            logger.warning("thinking_refused", model=info.name, error=str(exc)[:200])
            return await run(thinking=False)

    @staticmethod
    def _system_prompt(
        tools: list,
        extra_prompts: list[str],
        memory: dict | None,
        tool_prefix: str = "",
        volatile: str = "",
    ) -> str:
        """The prompt of a run with tools: the rules of a tool the run does not have are left out.

        `volatile` is what changes from run to run (the open tabs): it goes at the very end, after
        the stable part that the prompt cache holds.

        `tool_prefix` is for a model that calls the tools by another name (the Claude agent): its
        prompt also names only the tools it has.
        """
        tool_names = [tool.name for tool in tools]
        fixed_prompt = current_system_prompt(tool_names, only_given_tools=bool(tool_prefix))
        prompt = "\n\n".join([fixed_prompt, *extra_prompts])
        if tool_prefix:
            prompt = prefix_tool_names(prompt, tool_names, tool_prefix)

        prompt = with_memory(prompt, memory)

        return f"{prompt}\n\n{volatile}" if volatile else prompt

    async def review(
        self,
        turns: list[dict],
        draft: ReplyDraft,
        model_id: str | None,
        *,
        config: RunnableConfig,
        step_id: str,
        memory: dict | None = None,
    ) -> str:
        """The reply as it stands after the reviewer, when the settings and the model allow one."""
        if not (self.settings and self.settings.chat_review_enabled) or draft.asked:
            return draft.text

        # the answer of a Claude agent is not checked by another model
        if claude_agent_model(model_id) is not None:
            return draft.text
        info = await self.llm.catalog.resolve(model_id)
        if info.provider != "free_claude_code":
            return draft.text

        # nothing to check: a short answer with no tool result, no maths and no code
        used_tools = bool(draft.tool_results)
        has_maths_or_code = bool(_MATHS_OR_CODE.search(draft.text))
        is_long = len(draft.text) >= _REVIEW_LONG_CHARACTERS
        if not (used_tools or has_maths_or_code or is_long):
            return draft.text

        return await ChatReviewService(self.settings).review(
            turns,
            draft.text,
            info.name,
            tool_results=draft.tool_results,
            memory_context=build_memory_context(memory),
            config=config,
            step_id=step_id,
        )

    async def stream(
        self, messages: list[dict], model_id: str | None, memory: dict | None = None
    ) -> AsyncGenerator[dict, None]:
        """Gives {"text": piece} for each piece of the reply, then {"finish_reason": ...}.

        Raises ValueError when `model_id` is not in the catalog.
        """
        info = await self.llm.catalog.resolve(model_id)
        provider = await self.llm.get(info=info)

        request = ChatCompletionRequest(
            model=info.name,
            messages=await self._messages(
                messages, system_prompt=with_memory(current_system_prompt(), memory)
            ),
            max_tokens=_REPLY_MAX_TOKENS,
        )
        async for item in provider.stream_text(request):
            yield item

    async def _messages(
        self,
        turns: list[dict],
        can_read_more: bool = False,
        system_prompt: str | None = None,
    ) -> list[ChatMessage]:
        system_prompt = system_prompt or current_system_prompt()
        if self.attachments:  # reads the attached files; without it they are left out
            return await self.attachments.messages(turns, system_prompt, can_read_more)
        return [
            ChatMessage(role="system", content=system_prompt),
            *(ChatMessage(role=m["role"], content=m["content"]) for m in turns),
        ]

    async def title(self, first_message: str, model_id: str | None) -> str:
        """A short title for a conversation that starts with `first_message`."""
        # the smallest tier offered does it: a title needs no strong model
        models = await self.llm.catalog.models()
        smallest = next((m for m in models if m.id == _TITLE_MODEL_ID), None)
        info = smallest or await self.llm.catalog.resolve(model_id)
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
        text = (
            message.get("content")
            or message.get("reasoning_content")
            or message.get("reasoning")
            or ""
        )

        # the first line only, without the quotes some models add
        lines = text.strip().splitlines()
        title = lines[0].strip().strip("\"'“”‘’`*#").strip().rstrip(".") if lines else ""
        return title[:_TITLE_MAX_CHARACTERS].strip()

    async def models(self, user_id: str | None = None) -> dict:
        """The models of the catalog, and which of them is the agent's default.

        The Claude agent models are listed only when the flag is on for `user_id`.
        """
        models = await self.llm.catalog.models()
        default_id = (await self.llm.catalog.resolve()).id if models else None

        # the Claude agent models are offered only while the flag claude_agent is on and Claude can run
        is_flag_on = bool(self.flags) and await self.flags.is_enabled(
            FeatureFlag.CLAUDE_AGENT, user_id
        )
        is_route_on = (
            is_flag_on and self.claude is not None and await self.claude.is_available()
        )
        agent_models = [
            {
                "id": model.id,
                "name": model.id,
                "display_name": model.display_name,
                "description": model.description,
                "provider": "claude",
                "is_default": False,
            }
            for model in (CLAUDE_AGENT_MODELS if is_route_on else ())
        ]

        return {
            "default_id": default_id,
            "models": [
                {
                    "id": m.id,
                    "name": m.name,
                    "display_name": m.display_name or m.name,
                    "description": m.description,
                    # users see this: the proxy behind our own models is not named
                    "provider": "" if m.provider == "free_claude_code" else m.provider,
                    "is_default": m.id == default_id,
                }
                for m in models
            ]
            + agent_models,
        }
