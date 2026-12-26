"""The tools of a chat run, made in one place.

Two callers use it: the normal model loop (`ChatReplyService.answer_with_tools`) and the MCP bridge
that serves the same tools to a Claude agent, so no tool is made twice.
"""

import time
from dataclasses import dataclass, field

from langchain_core.runnables import RunnableConfig

from src.agents.chat.prompts.artifacts import build_artifact_context
from src.agents.chat.prompts.memory import build_memory_rules
from src.agents.chat.prompts.system import BROWSER_MISSING_RULES, BROWSER_RULES
from src.agents.common.llm import get_llm
from src.agents.common.progress import get_emit
from src.clients.backend_client import BackendClient
from src.core.config import Settings
from src.core.events import EventType
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.chat.browser_requests import BrowserRequests, BrowserSession
from src.services.file_content_service import FileContentService
from src.tools.artifact.chat_create_artifact import ChatCreateArtifactTool
from src.tools.artifact.chat_read_artifact import ChatReadArtifactTool
from src.tools.artifact.chat_update_artifact import ChatUpdateArtifactTool
from src.tools.browser.chat_browser import (
    BrowserAttachTool,
    BrowserBackTool,
    BrowserClickTool,
    BrowserDetachTool,
    BrowserFindTool,
    BrowserGroupTabsTool,
    BrowserListTool,
    BrowserNavigateTool,
    BrowserOpenTool,
    BrowserPressTool,
    BrowserReadTool,
    BrowserScrollTool,
    BrowserScreenshotTool,
    BrowserTabsTool,
    BrowserTypeTool,
    BrowserUngroupTabsTool,
    BrowserWaitTool,
)
from src.tools.chat_search.chat_search_chats import ChatSearchChatsTool
from src.tools.file.chat_create_file import ChatCreateFileTool
from src.tools.file.chat_read_attachment import ChatReadAttachmentTool
from src.tools.image.chat_generate_image import ChatGenerateImageTool
from src.tools.memory.chat_memory import MEMORY_TOOLS, MemorySession
from src.tools.pdf.chat_translate_pdf import ChatTranslatePdfTool
from src.skills.skill_registry import SkillRegistry, get_skill_registry
from src.tools.registry import get_tools
from src.tools.skill.chat_load_skill import ChatLoadSkillTool
from src.tools.subagent.chat_ask_expert import ChatAskExpertTool
from src.tools.subagent.chat_ask_illustrator import ChatAskIllustratorTool
from src.tools.user.chat_ask_user import ChatAskUserTool
from src.tools.web.chat_screenshot_url import ChatScreenshotUrlTool

# tools built for each run, so they are not in the registry
PER_RUN_TOOLS = (
    "load_skill",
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
    "browser_group_tabs",
    "browser_ungroup_tabs",
    "browser_scroll",
    "browser_press",
    "browser_navigate",
    "browser_back",
    "browser_wait",
    "browser_find",
    "browser_attach",
    "browser_detach",
)
# the Claude agent reaches the tools through an MCP server of this name: a tool is `mcp__duck__<name>`
MCP_SERVER_NAME = "duck"
MCP_TOOL_PREFIX = f"mcp__{MCP_SERVER_NAME}__"
# the only tools the expert subagent may have, each only when the chat has it too
EXPERT_TOOLS = ("web_search", "fetch_url")


@dataclass
class ChatRunContext:
    """What the tools of one run need to know about the run."""

    config: RunnableConfig  # its `emit` is where the events of the run go
    step_id: str
    turns: list[dict]
    run_id: str | None = None
    user_id: str | None = None
    conversation_id: str | None = None  # the extension reuses the tab this conversation opened
    artifacts: dict | None = None  # the documents of the conversation
    memory: dict | None = None  # what is remembered about the user
    browser: BrowserRequests | None = None  # given only when the caller has the extension
    browser_on: bool = False  # the browser tools are switched on (the flag browser_tools)
    can_call_tools: bool = True  # the model can call tools: subagents and memory need it
    model_name: str = ""  # the model the subagents run on
    prompt_cache: bool = False  # the feature flag prompt_cache: the subagents cache their prompts too


@dataclass
class BuiltTools:
    tools: list = field(default_factory=list)
    extra_prompts: list[str] = field(default_factory=list)  # what follows the fixed prompt
    config: RunnableConfig = field(
        default_factory=dict
    )  # the config of the run, as the tools need it


@dataclass
class ActiveRun:
    """The run a Claude agent is answering now: what a tool call of the agent needs."""

    built: BuiltTools
    step_id: str
    system_prompt: str  # who the agent is and what its tools are for: written to its CLAUDE.md
    ended_turn: bool = False  # a tool (ask_user) asked the user: the agent must stop and wait
    started_at: float = field(default_factory=time.monotonic)
    browser_calls: int = 0  # the browser tools the agent called: the run is summarised if any


class ChatToolBuilder:
    """Call from outside: build. Holds nothing of a run: the run is given to `build`."""

    def __init__(
        self,
        settings: Settings,
        tool_names: list[str],
        attachments: ChatAttachmentReader | None = None,
        skills: SkillRegistry | None = None,
    ):
        self._settings = settings
        self._tool_names = tool_names
        self._attachments = attachments
        self._skills = skills or get_skill_registry()

    def build(self, run: ChatRunContext) -> BuiltTools:
        """The tools of the run, the prompts they bring, and the config the loop must use."""
        settings = self._settings
        tool_names = self._tool_names
        config = run.config
        step_id = run.step_id
        run_id = run.run_id
        memory = run.memory
        can_call_tools = run.can_call_tools

        # PDFs the user attached to the conversation: the only files translate_pdf may read
        pdfs = {
            attachment["file_name"]: attachment
            for turn in run.turns
            for attachment in turn.get("attachments") or []
            if attachment["file_name"].lower().endswith(".pdf")
        }
        # the files (not the pictures) of the conversation: what read_attachment may read
        documents = {
            attachment["file_name"]: attachment
            for turn in run.turns
            for attachment in turn.get("attachments") or []
            if attachment.get("kind") != "image"
        }
        tools = get_tools([name for name in tool_names if name not in PER_RUN_TOOLS])

        # tools made for each run, because they deliver a file to this reply
        emit = get_emit(config)

        def on_file(file: dict) -> None:
            emit(EventType.FILE_READY, step_id=step_id, **file)

        if pdfs and "translate_pdf" in tool_names:
            tools.append(
                ChatTranslatePdfTool(
                    settings=settings,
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
        if documents and self._attachments and "read_attachment" in tool_names:
            tools.append(
                ChatReadAttachmentTool(
                    files=self._attachments.files,
                    ocr_languages=settings.chat_ocr_languages,
                    attachments=documents,
                )
            )
        if run_id and "create_artifact" in tool_names:
            tools.append(
                ChatCreateArtifactTool(
                    client=BackendClient(settings),
                    run_id=run_id,
                    on_artifact=lambda artifact: emit(
                        EventType.ARTIFACT,
                        step_id=step_id,
                        **artifact,
                    ),
                )
            )

        # the documents of the conversation: the model may read and edit only these
        # what follows the fixed prompt (browser, memory rules, then the documents), in this order:
        # the documents change from turn to turn, so they come last and the rest can be cached
        extra_prompts: list[str] = []
        document_context = ""
        artifacts = run.artifacts
        if run_id and artifacts and artifacts["items"]:
            allowed_ids = {item["id"] for item in artifacts["items"]}
            if "read_artifact" in tool_names:
                tools.append(
                    ChatReadArtifactTool(
                        client=BackendClient(settings),
                        run_id=run_id,
                        allowed_ids=allowed_ids,
                    )
                )
            if "update_artifact" in tool_names:
                tools.append(
                    ChatUpdateArtifactTool(
                        client=BackendClient(settings),
                        run_id=run_id,
                        allowed_ids=allowed_ids,
                        on_artifact=lambda artifact: emit(
                            EventType.ARTIFACT,
                            step_id=step_id,
                            **artifact,
                        ),
                    )
                )
            document_context = build_artifact_context(artifacts)
        if "ask_user" in tool_names:

            def on_question(question: str, options: list[str]) -> None:
                # the question is also the text of the reply, so the conversation history keeps it
                emit(EventType.TOKEN, step_id=step_id, text=question)
                emit(EventType.QUESTION, step_id=step_id, question=question, options=options)

            tools.append(ChatAskUserTool(on_question=on_question))
        if "create_file" in tool_names:
            tools.append(
                ChatCreateFileTool(
                    files=FileContentService(settings),
                    on_file=on_file,
                )
            )
        if "screenshot_url" in tool_names:
            tools.append(
                ChatScreenshotUrlTool(
                    settings=settings,
                    files=FileContentService(settings),
                    on_file=on_file,
                )
            )
        browser = run.browser
        if run.browser_on and browser is not None and run_id and run.user_id and can_call_tools:
            session = BrowserSession(browser, run_id, run.user_id, emit, run.conversation_id)
            browser_tools: list = [
                BrowserTabsTool(session=session),
                BrowserReadTool(session=session),
                BrowserListTool(session=session),
                BrowserClickTool(session=session),
                BrowserTypeTool(session=session),
                BrowserOpenTool(session=session),
                BrowserGroupTabsTool(session=session),
                BrowserUngroupTabsTool(session=session),
                BrowserScrollTool(session=session),
                BrowserPressTool(session=session),
                BrowserNavigateTool(session=session),
                BrowserBackTool(session=session),
                BrowserWaitTool(session=session),
                BrowserFindTool(session=session),
                BrowserAttachTool(session=session),
                BrowserDetachTool(session=session),
                BrowserScreenshotTool(
                    session=session,
                    files=FileContentService(settings),
                    on_file=on_file,
                ),
            ]
            tools += [tool for tool in browser_tools if tool.name in tool_names]
            if any(tool.name in tool_names for tool in browser_tools):
                extra_prompts.append(BROWSER_RULES)
        elif (
            run.browser_on
            and can_call_tools
            and any(name in tool_names for name in ("screenshot_url", "fetch_url"))
        ):
            # no extension: the model explains how to get it, and still uses the public fallback
            guide = settings.browser_extension_install_guide
            extra_prompts.append(BROWSER_MISSING_RULES.format(guide=guide))
        if "load_skill" in tool_names:
            tools.append(ChatLoadSkillTool(registry=self._skills))
        if "generate_image" in tool_names:
            image_tool = ChatGenerateImageTool(
                settings=settings,
                files=FileContentService(settings),
                on_file=on_file,
            )
            tools.append(image_tool)
            # it draws with generate_image, so switching that off switches this off too
            if can_call_tools and "ask_illustrator" in tool_names:
                tools.append(
                    ChatAskIllustratorTool(
                        llm=get_llm(settings, model=run.model_name, prompt_cache=run.prompt_cache),
                        image_tool=image_tool,
                    )
                )
        if can_call_tools and "ask_expert" in tool_names and settings.chat_max_specialists:
            tools.append(
                ChatAskExpertTool(
                    llm=get_llm(settings, model=run.model_name, prompt_cache=run.prompt_cache),
                    tools=get_tools([name for name in EXPERT_TOOLS if name in tool_names]),
                    tool_timeout=settings.tool_timeout_seconds,
                    max_calls=settings.chat_max_specialists,
                )
            )

        if can_call_tools and memory is not None:
            # what is in front of the model before it calls anything
            outside = any(turn.get("attachments") for turn in run.turns) or bool(
                artifacts and any(item.get("content") for item in artifacts["items"])
            )
            session = MemorySession(
                memory.get("documents") or [],
                on_change=lambda change: emit(EventType.MEMORY, **change),
                read_outside_content=outside,
            )
            memory_tools = self.memory_tools(session, MEMORY_TOOLS)
            tools += memory_tools + self.search_tools(memory, run_id)
            if memory_tools:
                rules = build_memory_rules(
                    memory.get("generate_memory", True), memory.get("include_sensitive", False)
                )
                extra_prompts.append(rules)
                config = {
                    **config,
                    "configurable": {
                        **(config.get("configurable") or {}),
                        "emit": session.watch(emit),
                    },
                }

        if document_context:
            extra_prompts.append(document_context)

        return BuiltTools(tools=tools, extra_prompts=extra_prompts, config=config)

    def catalogue(self) -> list:
        """Every tool the chat can have, whatever the run: the list an MCP client reads once.

        It is built for an imagined run that has a PDF, a document, memory and a browser, so each tool
        shows up. Only the tools of the real run (`build`) can be called.
        """
        pdf = {"file_name": "a.pdf", "kind": "file", "content_type": "application/pdf"}
        run = ChatRunContext(
            config={},
            step_id="",
            turns=[{"role": "user", "content": "", "attachments": [pdf]}],
            run_id="catalogue",
            user_id="catalogue",
            artifacts={
                "items": [{"id": "a", "title": "a", "version": 1, "content": ""}],
                "focused_id": None,
                "selection": None,
            },
            memory={"documents": []},
            browser=BrowserRequests(),
            browser_on=True,
        )

        return self.build(run).tools

    def memory_tools(self, session: MemorySession, kinds: tuple) -> list:
        """The memory tools of `kinds` that the chat has switched on (the code mode asks for fewer)."""
        return [
            kind(session=session)
            for kind in kinds
            if kind.model_fields["name"].default in self._tool_names
        ]

    def search_tools(self, memory: dict, run_id: str | None) -> list:
        if not (run_id and memory.get("search_chats", True) and "search_chats" in self._tool_names):
            return []
        return [ChatSearchChatsTool(client=BackendClient(self._settings), run_id=run_id)]
