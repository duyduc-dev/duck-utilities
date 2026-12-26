"""read_memory, save_memory, delete_memory for the chat: the user's memory documents.

Nothing is stored here: a change is reported, and the backend saves it (or asks the user first, when
the reply has read outside content). The tools are built for each run, so not in the registry. They
are private: document text reaches the client only as `memory` events, and is never logged.
"""

import re
import uuid
from typing import Callable

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.core.events import EventType
from src.core.exceptions import ToolFailedError

MAX_CHANGES = 3
MAX_DOCUMENTS = 100
MAX_TITLE_CHARACTERS = 80
MAX_DESCRIPTION_CHARACTERS = 200
MAX_CONTENT_CHARACTERS = 4000
MAX_TOTAL_CHARACTERS = 100_000
CATEGORIES = ("you", "topic", "area", "person")
# tools that put nothing written by someone else in front of the model. Any other tool counts as
# reading outside content, so a new tool is on the safe side until it is listed here
_OWN_CONTENT_TOOLS = frozenset(
    {
        "calculator",
        "current_time",
        "ask_user",
        "load_skill",
        "ask_illustrator",
        "generate_image",
        "create_file",
        "create_artifact",
    }
)

_SECRETS = [
    re.compile(pattern, flags)
    for pattern, flags in (
        (r"-----BEGIN [A-Z ]*PRIVATE KEY", 0),
        # well-known key and token shapes
        (r"\b(sk-[\w-]{16,}|[sr]k_(live|test)_\w{16,}|gh[opusr]_\w{20,}|github_pat_\w{20,})", 0),
        (r"\b(AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[abposr]-[\w-]{10,})", 0),
        (r"\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]+", 0),
        (r"://[^\s/:@]+:[^\s/@]+@", 0),  # user:password@host
        # "password is x", "API key: x", "mật khẩu là x"
        (
            r"(password|passwd|pwd|passcode|passphrase|pin( code)?|secret( key)?|token|"
            r"(api|access|private)[ _-]?key|mật khẩu|mã pin)\b\s*(is\b|are\b|là\b|[:=])\s*\S+",
            re.IGNORECASE,
        ),
    )
]
_CARD = re.compile(r"(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)")
_LONG_TOKEN = re.compile(r"[\w+=-]{32,}")


def looks_secret(text: str) -> bool:
    """Whether the text seems to hold a password, key, token or card number."""
    if any(pattern.search(text) for pattern in _SECRETS):
        return True
    if any(_luhn(re.sub(r"\D", "", match.group())) for match in _CARD.finditer(text)):
        return True
    # a long run that mixes capitals, small letters and digits is no word
    return any(
        all(re.search(kind, match.group()) for kind in ("[a-z]", "[A-Z]", r"\d"))
        for match in _LONG_TOKEN.finditer(text)
    )


def _luhn(digits: str) -> bool:
    total = 0
    for index, digit in enumerate(reversed(digits)):
        value = int(digit) * (2 if index % 2 else 1)
        total += value - 9 if value > 9 else value
    return total % 10 == 0


class MemorySession:
    """The memory of one reply: the documents as they stand, and what may still be changed."""

    def __init__(
        self,
        documents: list[dict],
        on_change: Callable[[dict], None] = lambda change: None,
        read_outside_content: bool = False,
        max_changes: int = MAX_CHANGES,
    ):
        self.documents = {document["id"]: dict(document) for document in documents}
        self.on_change = on_change
        self.read_outside_content = read_outside_content
        self.max_changes = max_changes
        self.changes = 0
        # the documents whose whole text the model has: only these may be replaced
        self.seen = {
            key for key, document in self.documents.items() if document["category"] == "you"
        }
        self._proposed: set[str] = set()  # titles waiting for the user's click, not in `documents`

    def watch(self, emit: Callable[..., None]) -> Callable[..., None]:
        """An `emit` that notes the calls of tools that read outside content."""

        def watched(type_: str, **fields) -> None:
            if type_ == EventType.TOOL_CALL and fields["tool"] not in _OWN_CONTENT_TOOLS:
                self.read_outside_content = True
            emit(type_, **fields)

        return watched

    def read(self, document_id: str) -> dict:
        document = self._known(document_id)
        self.seen.add(document_id)
        return {
            key: document.get(key, "") for key in ("category", "title", "description", "content")
        }

    def save(
        self,
        category: str,
        title: str,
        content: str,
        description: str = "",
        document_id: str | None = None,
    ) -> str:
        """Make a document, or replace the whole of the one with `document_id`."""
        self._check_limit()
        if document_id:
            self._known(document_id)
            if document_id not in self.seen:
                raise ToolFailedError("Read this document with read_memory before you replace it.")
        document = {
            "category": category,
            "title": " ".join(title.split()),
            "description": " ".join(description.split()),
            "content": content.strip(),
        }
        self._check(document, document_id)

        new_id = document_id or str(uuid.uuid4())
        if self.read_outside_content:
            self._proposed.add(document["title"].casefold())
        else:
            self.documents[new_id] = {"id": new_id, **document}
            self.seen.add(new_id)
        return self._report("update" if document_id else "add", new_id, document)

    def delete(self, document_id: str) -> str:
        self._check_limit()
        self._known(document_id)
        if not self.read_outside_content:
            del self.documents[document_id]
        return self._report("delete", document_id, {})

    def _check(self, document: dict, replaces: str | None) -> None:
        if document["category"] not in CATEGORIES:
            raise ToolFailedError(f"The category is one of: {', '.join(CATEGORIES)}.")
        for key, limit in (
            ("title", MAX_TITLE_CHARACTERS),
            ("description", MAX_DESCRIPTION_CHARACTERS),
            ("content", MAX_CONTENT_CHARACTERS),
        ):
            if len(document[key]) > limit:
                raise ToolFailedError(f"The {key} may be {limit} characters: shorten it.")
        if not document["title"] or not document["content"]:
            raise ToolFailedError("A document needs a title and content.")
        if looks_secret(
            "\n".join((document["title"], document["description"], document["content"]))
        ):
            raise ToolFailedError(
                "Refused: passwords, keys, tokens and card numbers are never saved."
            )

        title = document["title"].casefold()
        others = {key: other for key, other in self.documents.items() if key != replaces}
        for key, other in others.items():
            if other["title"].casefold() == title:
                raise ToolFailedError(f"A document with this title exists: extend it (id {key}).")
        if title in self._proposed:
            raise ToolFailedError("This title is already waiting for the user.")
        if not replaces and len(others) >= MAX_DOCUMENTS:
            raise ToolFailedError("Memory is full: merge or replace the least useful document.")
        total = sum(len(other["content"]) for other in others.values())
        if total + len(document["content"]) > MAX_TOTAL_CHARACTERS:
            raise ToolFailedError("Memory is full: shorten or delete a document first.")

    def _check_limit(self) -> None:
        if self.changes >= self.max_changes:
            raise ToolFailedError(
                f"No more memory changes: at most {self.max_changes} in one reply."
            )

    def _known(self, document_id: str) -> dict:
        if document_id not in self.documents:
            raise ToolFailedError("No saved document has this id.")
        return self.documents[document_id]

    def _report(self, action: str, document_id: str, document: dict) -> str:
        self.changes += 1
        self.on_change(
            {
                "action": action,
                "id": document_id,
                **document,
                "needs_confirmation": self.read_outside_content,
            }
        )
        state = (
            "Nothing is saved yet: the app asks the user to confirm. Do not say it is saved."
            if self.read_outside_content
            else f"Done (id {document_id})."
        )
        return f"{state} Do not write again what you already wrote."


class _MemoryTool(BaseTool):
    session: MemorySession
    model_config = {"arbitrary_types_allowed": True}

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")


# the limits are checked by the session, not the schema: a schema error quotes the text it refuses
class ReadMemoryInput(BaseModel):
    id: str = Field(description="The id of the document, from <user_memory>")


class SaveMemoryInput(BaseModel):
    category: str = Field(description="you, topic, area or person")
    title: str = Field(
        description=f"At most {MAX_TITLE_CHARACTERS} characters, different from the others"
    )
    description: str = Field(
        description=f"One line that says what the document holds, at most {MAX_DESCRIPTION_CHARACTERS} characters"
    )
    content: str = Field(
        description=f"The whole document in Markdown, at most {MAX_CONTENT_CHARACTERS} characters"
    )
    id: str | None = Field(
        default=None,
        description="The id of the document to replace; leave it out to make a new one",
    )


class DeleteMemoryInput(BaseModel):
    id: str = Field(description="The id of the document to remove")


class ChatReadMemoryTool(_MemoryTool):
    name: str = "read_memory"
    description: str = "Read a saved document about the user: its whole text."
    args_schema: type[BaseModel] = ReadMemoryInput
    metadata: dict = {"private": True}

    async def _arun(self, id: str) -> dict:
        return self.session.read(id)


class ChatSaveMemoryTool(_MemoryTool):
    name: str = "save_memory"
    description: str = (
        "Make a document of lasting facts or preferences the user stated, for future chats, or "
        "replace one with its new full text."
    )
    args_schema: type[BaseModel] = SaveMemoryInput
    metadata: dict = {"private": True, "after_answer": True}

    async def _arun(
        self, category: str, title: str, description: str, content: str, id: str | None = None
    ) -> str:
        return self.session.save(category, title, content, description, id)


class ChatDeleteMemoryTool(_MemoryTool):
    name: str = "delete_memory"
    description: str = (
        "Remove a saved document that is wrong or out of date, or that the user asks to forget."
    )
    args_schema: type[BaseModel] = DeleteMemoryInput
    metadata: dict = {"private": True, "after_answer": True}

    async def _arun(self, id: str) -> str:
        return self.session.delete(id)


MEMORY_TOOLS = (ChatReadMemoryTool, ChatSaveMemoryTool, ChatDeleteMemoryTool)
