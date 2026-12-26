"""Request/Response schemas for the API."""

import uuid
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from src.agents.chat.models import ChatPayload, MemoryDocument

from src.core.execution import ExecutionName
from src.tools.client.broker import MAX_RESULT_CHARACTERS


class ChatRequest(BaseModel):
    """Request to start a chat/agent run."""

    message: str = Field(
        default="",
        max_length=50_000,
        description="Required for chat/automatic routing; optional for an explicit file workflow",
    )
    thread_id: str | None = Field(
        default=None,
        pattern=r"^[A-Za-z0-9_-]{1,64}$",
        description="Leave empty to start a new thread",
    )
    workflow: ExecutionName | None = Field(
        default=None,
        description="Runnable agent or workflow name. If given, skip the intent router",
    )
    model_id: str | None = Field(
        default=None,
        max_length=64,
        description="Optional default for unassigned agents (catalog UUID or env). Agent assignments take precedence.",
    )
    payload: dict[str, Any] = Field(
        default_factory=dict,
        description="Agent/workflow input. Its shape is defined by the selected input_model "
        "(see GET /workflows) and validated by the core, never by the controller.",
    )


class RunStep(BaseModel):
    id: str
    label: str
    status: Literal["waiting", "running", "completed", "failed"]


class PageProgress(BaseModel):
    """Pages of the translate step."""

    total: int
    completed: int
    failed: int


class RunRecord(BaseModel):
    """Record of a run."""

    thread_id: str
    run_id: str
    status: Literal["queued", "running", "completed", "failed", "cancelled"]
    steps: list[RunStep]
    progress: PageProgress | None = None
    page_count: int | None = None
    result: dict[str, Any] | None = None
    error: str | None = None
    created_at: float
    updated_at: float


class ChatReplyRequest(ChatPayload):
    """Ask for the reply to the last message. `run_id` is the id of the assistant message."""

    run_id: uuid.UUID


class ToolResultRequest(BaseModel):
    """What the CLI says about one `client_tool_call`."""

    model_config = ConfigDict(extra="forbid")
    call_id: str = Field(alias="callId", min_length=1, max_length=64)
    status: Literal["ok", "error", "denied"]
    content: str = Field(max_length=MAX_RESULT_CHARACTERS)


class BrowserTab(BaseModel):
    id: int
    title: str = Field(default="", max_length=2000)
    url: str = Field(default="", max_length=4000)


class BrowserElement(BaseModel):
    tag: str = Field(max_length=100)
    label: str = Field(default="", max_length=1000)


class BrowserListedTab(BrowserTab):
    active: bool = False
    window_id: int | None = Field(default=None, alias="windowId")
    group_id: int | None = Field(default=None, alias="groupId")  # -1: in no group
    group_title: str | None = Field(default=None, max_length=200, alias="groupTitle")

    model_config = ConfigDict(populate_by_name=True)


class BrowserSkippedTab(BaseModel):
    """A tab the extension left out of a group or ungroup request, and why."""

    tab_id: int = Field(alias="tabId")
    reason: str = Field(max_length=500)

    model_config = ConfigDict(populate_by_name=True)


class BrowserResultRequest(BaseModel):
    """What the frontend says about one `browser_request`, after the extension did it."""

    run_id: str = Field(min_length=1, max_length=64)
    id: str = Field(min_length=1, max_length=64)
    ok: bool
    error: str | None = Field(default=None, max_length=2000)
    tab: BrowserTab | None = None
    image: str | None = Field(default=None, max_length=15_000_000, description="data:image/png;base64,...")
    text: str | None = Field(default=None, max_length=500_000)
    elements: list[BrowserElement] | None = Field(default=None, max_length=1000)
    tabs: list[BrowserListedTab] | None = Field(default=None, max_length=500)
    reason: str | None = Field(default=None, max_length=2000)  # why an `ok: false` did nothing
    # the result of group_tabs and ungroup_tabs
    group_id: int | None = Field(default=None, alias="groupId")
    group_title: str | None = Field(default=None, max_length=200, alias="groupTitle")
    tab_ids: list[int] | None = Field(default=None, max_length=500, alias="tabIds")
    skipped: list[BrowserSkippedTab] | None = Field(default=None, max_length=500)

    model_config = ConfigDict(populate_by_name=True)


class MemoryEditRequest(BaseModel):
    """Change the memory documents as `instruction` says, or take in the text of an import."""

    model_config = ConfigDict(extra="forbid")
    instruction: str = Field(min_length=1, max_length=20_000)
    mode: Literal["edit", "import"]
    include_sensitive: bool = False
    documents: list[MemoryDocument] = Field(default_factory=list, max_length=100)
    model_id: str | None = Field(default=None, max_length=64)


class ClaudeAgent(BaseModel):
    """One Claude agent of the chat, as the admin page shows it."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
    )
    name: str
    conversation_id: str | None
    state: Literal["idle", "done", "working", "blocked", "unknown"]
    busy: bool
    model: str | None
    idle_seconds: int | None


class ClaudeAgentList(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
    )
    enabled: bool
    max_agents: int
    idle_minutes: int
    agents: list[ClaudeAgent]


class ChatTitleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    first_message: str = Field(
        min_length=1,
        max_length=100_000,
    )
    model_id: str | None = Field(
        default=None,
        max_length=64,
    )
