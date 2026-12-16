"""Talks to the LLM for the chat: the reply, the title, and the models on offer."""

import asyncio
import re
import uuid
from pathlib import Path
from typing import AsyncGenerator

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig

from src.agents.chat.prompts.artifacts import build_artifact_context
from src.agents.chat.prompts.memory import build_memory_context, build_memory_rules
from src.agents.chat.prompts.system import BROWSER_MISSING_RULES, BROWSER_RULES, current_system_prompt
from src.agents.chat.prompts.title import TITLE_PROMPT
from src.agents.common.llm import get_llm
from src.agents.common.progress import get_emit
from src.agents.common.tool_loop import run_tool_loop
from src.core.config import Settings
from src.core.events import EventType
from src.core.feature_flags import FeatureFlag
from src.llm import LLMFactory
from src.llm.types import ChatCompletionRequest, ChatMessage, ImagePart
from src.core.logging import get_logger
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.chat.easter_egg import girlfriend_answer
from src.services.chat.reply_draft import ReplyDraft
from src.services.chat.review_service import ChatReviewService
from src.services.feature_flag_service import FeatureFlagService
from src.services.file_content_service import APP_ROOT, FileContentService
from src.clients.backend_client import BackendClient
from src.services.chat.browser_requests import BrowserRequests, BrowserSession
from src.tools.browser.chat_browser import (
    BrowserClickTool,
    BrowserListTool,
    BrowserOpenTool,
    BrowserReadTool,
    BrowserScreenshotTool,
    BrowserTabsTool,
    BrowserTypeTool,
)
from src.tools.artifact.chat_create_artifact import ChatCreateArtifactTool
from src.tools.artifact.chat_read_artifact import ChatReadArtifactTool
from src.tools.artifact.chat_update_artifact import ChatUpdateArtifactTool
from src.tools.user.chat_ask_user import ChatAskUserTool
from src.tools.file.chat_create_file import ChatCreateFileTool
from src.tools.file.chat_read_attachment import ChatReadAttachmentTool
from src.tools.image.chat_generate_image import ChatGenerateImageTool
from src.tools.chat_search.chat_search_chats import ChatSearchChatsTool
from src.tools.memory.chat_memory import MEMORY_TOOLS, MemorySession
from src.tools.pdf.chat_translate_pdf import ChatTranslatePdfTool
from src.tools.registry import get_tools
from src.tools.subagent.chat_ask_expert import ChatAskExpertTool
from src.tools.subagent.chat_ask_illustrator import ChatAskIllustratorTool
from src.tools.web.chat_screenshot_url import ChatScreenshotUrlTool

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
# tools built for each run, so they are not in the registry
_PER_RUN_TOOLS = (
    "translate_pdf",
    "generate_image",
    "screenshot_url",
    "create_file",
    "read_attachment",
    "create_artifact",
    "read_artifact",
    "update_artifact",
    "ask_user",
    "ask_expert",
    "ask_illustrator",
    "read_memory",
    "save_memory",
    "delete_memory",
    "search_chats",
    "browser_tabs",
    "browser_screenshot",
    "browser_read",
    "browser_list",
    "browser_click",
    "browser_type",
    "browser_open",
)
# the only tools the expert subagent may have, each only when the chat has it too
_EXPERT_TOOLS = ("web_search", "fetch_url")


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


class ChatReplyService:
    """Call from outside: stream, answer_with_tools, title, models. Nothing is stored here."""

    def __init__(
        self,
        llm: LLMFactory,
        attachments: ChatAttachmentReader | None = None,
        settings: Settings | None = None,
        flags: FeatureFlagService | None = None,
    ):
        self.llm = llm
        self.attachments = attachments
        self.settings = settings
        self.flags = flags or (FeatureFlagService(settings) if settings else None)
        self.tool_names = settings.chat_tool_names if settings else []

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
    ) -> str | None:
        """Let the model call tools while it answers; returns the final text.

        The text and the tool calls reach the client as events through `config`. Returns None
        when this model or this request has no tools: the caller then uses `stream`.
        `artifacts` are the documents of the conversation: the model may read and edit them.
        `memory` is what is remembered about the user; with it the model may read and change the documents.
        `browser` is given only when the caller has the browser extension: the model may then control
        a tab of the user's own browser, for the user `user_id`.
        """
        if await self.flags.is_enabled(FeatureFlag.HERDR_CHAT):
            logger.info("herdr chat route requested, not built yet")

        info = await self.llm.catalog.resolve(model_id)
        can_call_tools = info.provider == "free_claude_code" and info.supports_tools

        # PDFs the user attached to the conversation: the only files translate_pdf may read
        pdfs = {
            attachment["file_name"]: attachment
            for turn in turns
            for attachment in turn.get("attachments") or []
            if attachment["file_name"].lower().endswith(".pdf")
        }
        # the files (not the pictures) of the conversation: what read_attachment may read
        documents = {
            attachment["file_name"]: attachment
            for turn in turns
            for attachment in turn.get("attachments") or []
            if attachment.get("kind") != "image"
        }
        tools = get_tools([name for name in self.tool_names if name not in _PER_RUN_TOOLS])

        # tools made for each run, because they deliver a file to this reply
        emit = get_emit(config)

        def on_file(file: dict) -> None:
            emit(EventType.FILE_READY, step_id=step_id, **file)

        if pdfs and "translate_pdf" in self.tool_names:
            tools.append(
                ChatTranslatePdfTool(
                    settings=self.settings,
                    pdfs=pdfs,
                    on_file=on_file,
                    on_progress=lambda kind, fields: emit(
                        EventType.TOOL_STEP,
                        tool="translate_pdf",
                        kind=kind,
                        **fields,
                    ),
                )
            )
        if documents and self.attachments and "read_attachment" in self.tool_names:
            tools.append(
                ChatReadAttachmentTool(
                    files=self.attachments.files,
                    ocr_languages=self.settings.chat_ocr_languages,
                    attachments=documents,
                )
            )
        if run_id and "create_artifact" in self.tool_names:
            tools.append(
                ChatCreateArtifactTool(
                    client=BackendClient(self.settings),
                    run_id=run_id,
                    on_artifact=lambda artifact: emit(
                        EventType.ARTIFACT,
                        step_id=step_id,
                        **artifact,
                    ),
                )
            )

        # the documents of the conversation: the model may read and edit only these
        # what follows the fixed prompt (documents, browser, memory rules), in this order
        extra_prompts: list[str] = []
        if run_id and artifacts and artifacts["items"]:
            allowed_ids = {item["id"] for item in artifacts["items"]}
            if "read_artifact" in self.tool_names:
                tools.append(
                    ChatReadArtifactTool(
                        client=BackendClient(self.settings),
                        run_id=run_id,
                        allowed_ids=allowed_ids,
                    )
                )
            if "update_artifact" in self.tool_names:
                tools.append(
                    ChatUpdateArtifactTool(
                        client=BackendClient(self.settings),
                        run_id=run_id,
                        allowed_ids=allowed_ids,
                        on_artifact=lambda artifact: emit(
                            EventType.ARTIFACT,
                            step_id=step_id,
                            **artifact,
                        ),
                    )
                )
            extra_prompts.append(build_artifact_context(artifacts))
        if "ask_user" in self.tool_names:

            def on_question(question: str, options: list[str]) -> None:
                # the question is also the text of the reply, so the conversation history keeps it
                emit(EventType.TOKEN, step_id=step_id, text=question)
                emit(EventType.QUESTION, step_id=step_id, question=question, options=options)

            tools.append(ChatAskUserTool(on_question=on_question))
        if "create_file" in self.tool_names:
            tools.append(
                ChatCreateFileTool(
                    files=FileContentService(self.settings),
                    on_file=on_file,
                )
            )
        if "screenshot_url" in self.tool_names:
            tools.append(
                ChatScreenshotUrlTool(
                    settings=self.settings,
                    files=FileContentService(self.settings),
                    on_file=on_file,
                )
            )
        browser_on = await self.flags.is_enabled(FeatureFlag.BROWSER_TOOLS)
        if browser_on and browser is not None and run_id and user_id and can_call_tools:
            session = BrowserSession(browser, run_id, user_id, emit)
            browser_tools: list = [
                BrowserTabsTool(session=session),
                BrowserReadTool(session=session),
                BrowserListTool(session=session),
                BrowserClickTool(session=session),
                BrowserTypeTool(session=session),
                BrowserOpenTool(session=session),
                BrowserScreenshotTool(
                    session=session,
                    files=FileContentService(self.settings),
                    on_file=on_file,
                ),
            ]
            tools += [tool for tool in browser_tools if tool.name in self.tool_names]
            if any(tool.name in self.tool_names for tool in browser_tools):
                extra_prompts.append(BROWSER_RULES)
        elif browser_on and can_call_tools and any(name in self.tool_names for name in ("screenshot_url", "fetch_url")):
            # no extension: the model explains how to get it, and still uses the public fallback
            guide = self.settings.browser_extension_install_guide
            extra_prompts.append(BROWSER_MISSING_RULES.format(guide=guide))
        if "generate_image" in self.tool_names:
            image_tool = ChatGenerateImageTool(
                settings=self.settings,
                files=FileContentService(self.settings),
                on_file=on_file,
            )
            tools.append(image_tool)
            # it draws with generate_image, so switching that off switches this off too
            if can_call_tools and "ask_illustrator" in self.tool_names:
                tools.append(
                    ChatAskIllustratorTool(
                        llm=get_llm(self.settings, model=info.name),
                        image_tool=image_tool,
                    )
                )
        if can_call_tools and "ask_expert" in self.tool_names and self.settings.chat_max_specialists:
            tools.append(
                ChatAskExpertTool(
                    llm=get_llm(self.settings, model=info.name),
                    tools=get_tools([name for name in _EXPERT_TOOLS if name in self.tool_names]),
                    tool_timeout=self.settings.tool_timeout_seconds,
                    max_calls=self.settings.chat_max_specialists,
                )
            )

        if can_call_tools and memory is not None:
            # what is in front of the model before it calls anything
            outside = any(turn.get("attachments") for turn in turns) or bool(
                artifacts and any(item.get("content") for item in artifacts["items"])
            )
            session = MemorySession(
                memory.get("documents") or [],
                on_change=lambda change: emit(EventType.MEMORY, **change),
                read_outside_content=outside,
            )
            memory_tools = self._memory_tools(session, MEMORY_TOOLS)
            tools += memory_tools + self._search_tools(memory, run_id)
            if memory_tools:
                rules = build_memory_rules(
                    memory.get("generate_memory", True), memory.get("include_sensitive", False)
                )
                extra_prompts.append(rules)
                config = {
                    **config,
                    "configurable": {**(config.get("configurable") or {}), "emit": session.watch(emit)},
                }

        logger.debug(
            "chat_run_tools",
            run_id=run_id,
            tools=[tool.name for tool in tools],
            can_call_tools=can_call_tools,
            browser_connected=browser is not None,
        )
        if not can_call_tools or not tools:
            return None

        # the rules of a tool this run does not have are left out of the fixed prompt
        fixed_prompt = current_system_prompt([tool.name for tool in tools])
        system_prompt = with_memory("\n\n".join([fixed_prompt, *extra_prompts]), memory)

        # the same messages as `stream`, in the format of LangChain
        can_read_more = any(tool.name == "read_attachment" for tool in tools)
        messages = to_langchain_messages(
            await self._messages(turns, can_read_more, system_prompt)
        )

        async def run(thinking: bool) -> str:
            return await run_tool_loop(
                get_llm(self.settings, model=info.name, thinking=thinking),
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

    def _memory_tools(self, session: MemorySession, kinds: tuple) -> list:
        return [
            kind(session=session)
            for kind in kinds
            if kind.model_fields["name"].default in self.tool_names
        ]

    def _search_tools(self, memory: dict, run_id: str | None) -> list:
        if not (run_id and memory.get("search_chats", True) and "search_chats" in self.tool_names):
            return []
        return [ChatSearchChatsTool(client=BackendClient(self.settings), run_id=run_id)]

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

    async def models(self) -> dict:
        """The models of the catalog, and which of them is the agent's default."""
        models = await self.llm.catalog.models()
        default_id = (await self.llm.catalog.resolve()).id if models else None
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
            ],
        }
