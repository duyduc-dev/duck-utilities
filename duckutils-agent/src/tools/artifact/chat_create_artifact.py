"""create_artifact for the chat: makes a document that opens next to the chat, and that the user can edit.

It needs the run to deliver the artifact, so it is built for each run and is not in the registry. The
backend saves the document for the user of the reply being written (the run id says which), links it
to the conversation, and returns its id. The tool then reports it through `on_artifact`, so the client
shows a card and opens the panel.
"""

from typing import Callable

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.clients.backend_client import BackendClient

_MAX_CONTENT_CHARACTERS = 150_000  # the backend allows 200 KB: UTF-8 can take 3 bytes a character


class CreateArtifactInput(BaseModel):
    title: str = Field(
        min_length=1,
        max_length=200,
        description="Short title of the document, in the language of the content",
    )
    content: str = Field(
        min_length=1,
        max_length=_MAX_CONTENT_CHARACTERS,
        description=(
            "The whole document in Markdown: headings, lists, tables, **bold**, code blocks, "
            "$$ ... $$ for formulas and $ ... $ inline. Start with the content, not with the title."
        ),
    )


class ChatCreateArtifactTool(BaseTool):
    name: str = "create_artifact"
    description: str = (
        "Create a document (study notes, a report, a plan, an email, an article, a guide) that "
        "opens beside the chat, where the user can read, edit and keep it. Use it for any "
        "substantial piece of writing the user may want to reuse, not for a short answer. The "
        "document is shown to the user, so do not write its text again in your reply: say in a "
        "sentence what you made."
    )
    args_schema: type[BaseModel] = CreateArtifactInput
    client: BackendClient
    run_id: str  # the reply being written: the backend finds the user and the conversation from it
    on_artifact: Callable[[dict], None]  # called with the artifact made for the user

    async def _arun(self, title: str, content: str) -> dict | str:
        try:
            artifact = await self.client.create_artifact(
                self.run_id,
                artifact_type="doc",
                title=title,
                content_text=content,
            )
        except Exception as exc:
            return f"The document could not be saved: {str(exc) or type(exc).__name__}."

        self.on_artifact(
            {
                "id": artifact["id"],
                "type": artifact["type"],
                "title": artifact["title"],
                "version": artifact["version"],
                "action": "created",
            }
        )
        return {
            "status": "completed",
            "title": artifact["title"],
            "note": "The document is open beside the chat. Do not write its text again.",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
