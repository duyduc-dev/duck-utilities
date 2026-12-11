"""update_artifact for the chat: changes a document of this conversation in place.

The model gives find-and-replace edits (or the whole new text). The tool reads the document, checks that
it is still the version the model read, applies the edits, and writes the result. The backend keeps the
version the user had, so the change can be undone, and refuses the write if someone saved in between.
Then `on_artifact` reports the change, so the client updates the open document.
"""

from typing import Callable

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.clients.backend_client import BackendClient

_MAX_CONTENT_CHARACTERS = 150_000  # the backend allows 200 KB: UTF-8 can take 3 bytes a character


class ArtifactEdit(BaseModel):
    find: str = Field(
        min_length=1,
        description="Exact text of the document to replace. It must appear exactly once.",
    )
    replace: str = Field(description="The text to put there. Empty removes the found text.")


class UpdateArtifactInput(BaseModel):
    id: str = Field(description="Id of the document, from the list of documents of this conversation")
    based_on_version: int = Field(
        ge=1,
        description="The version of the document you last read or were shown",
    )
    edits: list[ArtifactEdit] | None = Field(
        default=None,
        max_length=50,
        description="Small changes, applied in order. Prefer these: they keep everything you do not touch.",
    )
    content: str | None = Field(
        default=None,
        max_length=_MAX_CONTENT_CHARACTERS,
        description="The whole new document in Markdown, only to rewrite it entirely. Not together with edits.",
    )


class ChatUpdateArtifactTool(BaseTool):
    name: str = "update_artifact"
    description: str = (
        "Change a document of this conversation, which is open beside the chat. Use it when the "
        "user asks to change, shorten, extend, fix or translate that document. Give small "
        "find-and-replace edits, or the whole new text to rewrite it. The user sees the change "
        "at once, so do not write the document again in your reply: say in a sentence what you "
        "changed. If it answers that the document changed, call read_artifact and try again."
    )
    args_schema: type[BaseModel] = UpdateArtifactInput
    client: BackendClient
    run_id: str  # the reply being written: the backend finds the user and the conversation from it
    allowed_ids: set[str]  # the documents of this conversation
    on_artifact: Callable[[dict], None]  # called with the document that was changed

    async def _arun(
        self,
        id: str,
        based_on_version: int,
        edits: list[ArtifactEdit] | None = None,
        content: str | None = None,
    ) -> dict | str:
        if id not in self.allowed_ids:
            return "That document is not part of this conversation."

        if bool(edits) == (content is not None):
            return "Give either edits or content, not both and not neither."

        try:
            current = await self.client.get_artifact(self.run_id, id)
        except Exception as exc:
            return f"The document could not be read: {str(exc) or type(exc).__name__}."

        # the model must have seen what it changes
        if current["version"] != based_on_version:
            return (
                f"The document changed: it is now version {current['version']}, not "
                f"{based_on_version}. Call read_artifact, then edit again."
            )

        text = current["contentText"]

        if content is not None:
            new_text = content
        else:
            new_text = text
            for number, edit in enumerate(edits, start=1):
                found = new_text.count(edit.find)
                if found == 0:
                    return f"Edit {number} was not applied: its text was not found. Nothing was changed."
                if found > 1:
                    return (
                        f"Edit {number} was not applied: its text appears {found} times. "
                        "Include more of the text around it. Nothing was changed."
                    )
                new_text = new_text.replace(edit.find, edit.replace, 1)

        if new_text == text:
            return "Nothing to change: the document already has this text."

        try:
            updated = await self.client.update_artifact(
                self.run_id,
                id,
                content_text=new_text,
                based_on_version=based_on_version,
            )
        except Exception as exc:
            return f"The document was not changed: {str(exc) or type(exc).__name__}."

        self.on_artifact(
            {
                "id": updated["id"],
                "type": updated["type"],
                "title": updated["title"],
                "version": updated["version"],
                "version_before": based_on_version,
                "action": "updated",
            }
        )
        return {
            "status": "completed",
            "title": updated["title"],
            "version": updated["version"],
            "note": "The user sees the change. Say in a sentence what you changed; do not write the text again.",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
