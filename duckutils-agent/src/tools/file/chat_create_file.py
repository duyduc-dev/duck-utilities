"""create_file for the chat: writes a text file and attaches it to the reply as a download.

It needs the run to deliver the file, so it is built for each run and is not in the registry.
Only text and source-code extensions are allowed. The backend serves every generated file as a
download (never inline), so a `.html` or `.js` file cannot run inside the app.
"""

import uuid
from typing import Callable

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.services.file_content_service import FileContentService

# the bucket of the backend's chat attachments (ConversationAttachmentService.BUCKET)
_CHAT_BUCKET = "chat-attachments"
_MAX_CONTENT_BYTES = 500_000
_FILE_NAME_MAX_CHARACTERS = 100
_CONTENT_TYPES = {
    "txt": "text/plain",
    "md": "text/markdown",
    "csv": "text/csv",
    "json": "application/json",
    "xml": "application/xml",
    "yaml": "text/yaml",
    "yml": "text/yaml",
    "toml": "text/plain",
    "ini": "text/plain",
    "log": "text/plain",
    "html": "text/html",
    "css": "text/css",
    "js": "text/javascript",
    "jsx": "text/javascript",
    "ts": "text/plain",
    "tsx": "text/plain",
    "py": "text/x-python",
    "java": "text/plain",
    "kt": "text/plain",
    "go": "text/plain",
    "rs": "text/plain",
    "c": "text/plain",
    "h": "text/plain",
    "cpp": "text/plain",
    "cs": "text/plain",
    "php": "text/plain",
    "rb": "text/plain",
    "swift": "text/plain",
    "sql": "text/plain",
    "sh": "text/x-shellscript",
}


class CreateFileInput(BaseModel):
    file_name: str = Field(
        min_length=3,
        max_length=_FILE_NAME_MAX_CHARACTERS,
        description="Name of the file with its extension, e.g. 'index.ts'. No folders.",
    )
    content: str = Field(
        min_length=1,
        description="The whole text of the file",
    )


class ChatCreateFileTool(BaseTool):
    name: str = "create_file"
    description: str = (
        "Create a text or source-code file (.txt .md .csv .json .html .css .js .ts .tsx .py "
        ".java .sql .sh .yaml ...) and attach it to your reply, so the user can download it. "
        "Use it when the user asks you to create, generate or save a file. The file is "
        "attached to your reply, so do not write a link to it, and do not paste the whole "
        "content again."
    )
    args_schema: type[BaseModel] = CreateFileInput
    files: FileContentService
    on_file: Callable[[dict], None]  # called with the file made for the user

    async def _arun(self, file_name: str, content: str) -> dict | str:
        name = file_name.strip()
        extension = name.rsplit(".", 1)[1].lower() if "." in name else ""
        if "/" in name or "\\" in name or extension not in _CONTENT_TYPES:
            return (
                "The file name must be a plain name with one of these extensions: "
                f"{', '.join(sorted(_CONTENT_TYPES))}."
            )

        data = content.encode("utf-8")
        if len(data) > _MAX_CONTENT_BYTES:
            return f"The file is too large: at most {_MAX_CONTENT_BYTES} bytes."

        # no folders in the stored name: the backend upload refuses "/"
        path = f"{uuid.uuid4()}.{extension}"
        try:
            await self.files.upload(
                data,
                bucket=_CHAT_BUCKET,
                name=path,
                content_type=_CONTENT_TYPES[extension],
            )
        except Exception as exc:
            return f"The file could not be saved: {str(exc) or type(exc).__name__}."

        self.on_file(
            {
                "file_name": name,
                "path": path,
                "content_type": _CONTENT_TYPES[extension],
            }
        )
        return {
            "status": "completed",
            "note": "The file is attached to this reply. Do not write a link to it.",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
