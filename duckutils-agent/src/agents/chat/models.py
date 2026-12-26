"""Input accepted by the agent."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ChatAttachment(BaseModel):
    """A file the user attached: it is read from the backend storage when the reply is made."""

    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=64)
    file_name: str = Field(min_length=1, max_length=255)
    content_type: str = Field(default="", max_length=255)
    kind: Literal["image", "file"]
    bucket: str = Field(min_length=1, max_length=255)
    path: str = Field(min_length=1, max_length=1024)


# what the model reads for a message that holds only attached files (the text is empty)
ONLY_FILES_NOTE = "The user sent only the attached files."


class ChatTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str = Field(
        max_length=100_000,
        description="The text. May be empty only when the turn has attachments",
    )
    attachments: list[ChatAttachment] = Field(
        default_factory=list,
        max_length=10,
    )

    @model_validator(mode="after")
    def has_text_or_files(self):
        if self.content.strip():
            return self

        # no text and no file: nothing to answer
        if not self.attachments:
            raise ValueError("a message needs text or an attached file")

        # files only: the model, the history, the title and the memory all read this line instead of nothing
        self.content = ONLY_FILES_NOTE
        return self


class ChatArtifact(BaseModel):
    """A document the assistant may read and edit in this reply. `content` is only set for the focused one."""

    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(max_length=255)
    version: int = Field(ge=1)
    updated_at: str | None = Field(default=None, max_length=64)
    content: str | None = Field(default=None, max_length=210_000)


class ChatArtifacts(BaseModel):
    """The documents of the conversation, and the one the user's message is about."""

    model_config = ConfigDict(extra="forbid")
    items: list[ChatArtifact] = Field(max_length=50)
    focused_id: str | None = Field(default=None, max_length=64)
    selection: str | None = Field(default=None, max_length=20_000)


MemoryCategory = Literal["you", "topic", "area", "person"]


class MemoryDocument(BaseModel):
    """One titled Markdown document of what is remembered about the user."""

    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=64)
    category: MemoryCategory
    title: str = Field(max_length=80)
    description: str = Field(default="", max_length=200)
    content: str = Field(max_length=4000)
    updated_at: str | None = Field(default=None, max_length=64)


class ChatMemory(BaseModel):
    """What the backend remembers about the user. Never stored or logged here."""

    model_config = ConfigDict(extra="forbid")
    custom_instructions: str = Field(default="", max_length=4000)
    search_chats: bool = True
    generate_memory: bool = True
    include_sensitive: bool = False
    documents: list[MemoryDocument] = Field(default_factory=list, max_length=100)


class ChatPayload(BaseModel):
    """The conversation so far. The last turn is the user message to answer."""

    model_config = ConfigDict(extra="forbid")
    messages: list[ChatTurn] = Field(
        min_length=1,
        max_length=500,
    )
    model_id: str | None = Field(
        default=None,
        max_length=64,
        description="A model id from GET /chat/models; empty = the agent's default",
    )
    artifacts: ChatArtifacts | None = Field(
        default=None,
        description="The documents of the conversation: the only ones the assistant may read or edit",
    )
    memory: ChatMemory | None = Field(
        default=None,
        description="The user's instructions, memory switches and documents",
    )
    client_tools: list[Literal["read_file", "list_files", "edit_file", "run_command"]] = Field(
        default_factory=list,
        max_length=4,
        description="CLI coding mode: the tools the caller runs on the user's machine",
    )

    conversation_id: str | None = Field(
        default=None,
        pattern=r"^[A-Za-z0-9_-]{1,64}$",
        description="The id of the conversation; the Claude agent route keeps one work folder and session for it. Only letters, digits, - and _",
    )

    browser_connected: bool = Field(
        default=False,
        description="The frontend that sends this has the Duck browser extension: only then the model gets the browser tools",
    )

    @model_validator(mode="after")
    def last_turn_is_from_the_user(self):
        if self.messages[-1].role != "user":
            raise ValueError("the last message must be from the user")
        return self
