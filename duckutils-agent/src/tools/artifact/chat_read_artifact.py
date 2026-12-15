"""read_artifact for the chat: reads a document of this conversation, or one section of it.

It is built for each run with the ids the conversation may use. The backend decides again which
documents the reply may read, so an id outside the list is refused there too.
"""

import re

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.clients.backend_client import BackendClient

_MAX_RETURNED_CHARACTERS = 60_000
_HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")


class ReadArtifactInput(BaseModel):
    id: str = Field(
        description="Id of the document, from the list of documents of this conversation"
    )
    heading: str | None = Field(
        default=None,
        description=(
            "Read only the section under the heading with this text (without the # marks). "
            "Leave it out to read the whole document."
        ),
    )


class ChatReadArtifactTool(BaseTool):
    name: str = "read_artifact"
    description: str = "Read a document of this conversation (version and Markdown), or one section by heading. Use it before changing a long document you have not seen, and when update_artifact says it changed."
    args_schema: type[BaseModel] = ReadArtifactInput
    client: BackendClient
    run_id: str  # the reply being written: the backend finds the user and the conversation from it
    allowed_ids: set[str]  # the documents of this conversation

    async def _arun(self, id: str, heading: str | None = None) -> dict | str:
        if id not in self.allowed_ids:
            return "That document is not part of this conversation."

        try:
            artifact = await self.client.get_artifact(self.run_id, id)
        except Exception as exc:
            return f"The document could not be read: {str(exc) or type(exc).__name__}."

        text = artifact["contentText"]

        # one section: from its heading to the next heading of the same level or higher
        if heading:
            lines = text.splitlines()
            headings = []  # (line number, level, text), outside code blocks
            in_code = False
            for number, line in enumerate(lines):
                if line.lstrip().startswith("```"):
                    in_code = not in_code
                    continue
                match = None if in_code else _HEADING.match(line)
                if match:
                    headings.append((number, len(match.group(1)), match.group(2)))

            wanted = heading.strip().lstrip("#").strip().lower()
            found = next((item for item in headings if item[2].lower() == wanted), None)
            if found is None:
                known = ", ".join(f'"{item[2]}"' for item in headings) or "none"
                return f'There is no heading "{heading}". Headings: {known}.'

            start, level, _ = found
            end = next(
                (
                    number
                    for number, other_level, _ in headings
                    if number > start and other_level <= level
                ),
                len(lines),
            )
            text = "\n".join(lines[start:end])

        truncated = len(text) > _MAX_RETURNED_CHARACTERS
        return {
            "title": artifact["title"],
            "version": artifact["version"],
            "content": text[:_MAX_RETURNED_CHARACTERS],
            "note": "Cut short: read a section by heading for the rest." if truncated else "",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
