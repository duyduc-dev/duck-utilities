"""read_attachment for the chat: reads the pages of, or searches in, a file the user attached.

The files of a conversation are sent to the model as a short preview when they are long. This tool
lets the model read the rest: some pages, or the places where a word is found. It is built for each
run with the files of this conversation, so the model never sees storage paths and cannot name a
file of another user.
"""

import asyncio
import re

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.services.chat.document import ChatDocument
from src.services.file_content_service import FileContentService

_MAX_CHARACTERS = 20_000
_MAX_PAGES_PER_CALL = 10
_DEFAULT_PAGES = 5
_MAX_MATCHES = 15
_SNIPPET_RADIUS = 200
_PAGE_RANGE = re.compile(r"^\s*(\d+)\s*(?:-\s*(\d+))?\s*$")


class ReadAttachmentInput(BaseModel):
    file_name: str = Field(
        min_length=1,
        max_length=255,
        description="Name of a file the user attached, exactly as shown",
    )
    pages: str | None = Field(
        default=None,
        max_length=20,
        description="Pages to read: '7' or '40-48', at most 10. Text files are in sections.",
    )
    query: str | None = Field(
        default=None,
        max_length=200,
        description="Words to look for: returns the pages that contain them, with the text around",
    )


class ChatReadAttachmentTool(BaseTool):
    name: str = "read_attachment"
    description: str = (
        "Read a long PDF or text file the user attached. Give 'pages' to read some pages (a "
        "scanned page is read with OCR), or 'query' to find where words appear. With neither, it "
        "reads the first pages and tells you how many there are. Use it when a file preview is cut."
    )
    args_schema: type[BaseModel] = ReadAttachmentInput
    metadata: dict = {"timeout_seconds": 300}  # OCR of ten scanned pages
    files: FileContentService
    ocr_languages: str
    attachments: dict[str, dict]  # file name -> attachment of this conversation

    async def _arun(
        self,
        file_name: str,
        pages: str | None = None,
        query: str | None = None,
    ) -> str:
        attachment = self.attachments.get(file_name)
        if attachment is None:
            return (
                f"No attached file named '{file_name}'. Attached files: {sorted(self.attachments)}"
            )

        try:
            data = await self.files.read_bytes(attachment["path"], bucket=attachment["bucket"])
            # reading pages and OCR are blocking work
            return await asyncio.to_thread(
                self._read,
                file_name,
                attachment.get("content_type", ""),
                data,
                pages,
                query,
            )
        except ValueError as exc:
            return f"Cannot read '{file_name}': {exc}."
        except Exception as exc:
            return f"Cannot read '{file_name}': {str(exc) or type(exc).__name__}."

    def _read(
        self,
        file_name: str,
        content_type: str,
        data: bytes,
        pages: str | None,
        query: str | None,
    ) -> str:
        with ChatDocument(file_name, content_type, data, self.ocr_languages) as document:
            total = document.page_count
            unit = document.unit
            if total == 0:
                return f"'{file_name}' has no text."

            if query:
                needle = query.lower()
                found = []
                for number in range(1, total + 1):
                    text = document.text_layer(number)
                    lowered = text.lower()
                    start = lowered.find(needle)
                    if start == -1:
                        continue

                    begin = max(0, start - _SNIPPET_RADIUS)
                    end = min(len(text), start + len(needle) + _SNIPPET_RADIUS)
                    found.append(f"[{unit} {number}] …{' '.join(text[begin:end].split())}…")
                    if len(found) >= _MAX_MATCHES:
                        break

                if found:
                    return f"'{query}' in '{file_name}' ({total} {unit}s):\n\n" + "\n\n".join(found)

                scanned = not any(document.text_layer(number) for number in range(1, total + 1))
                if scanned:
                    return (
                        f"'{file_name}' has no text layer ({total} {unit}s, scanned), so it cannot "
                        f"be searched. Read {unit}s with 'pages' instead."
                    )

                return f"'{query}' was not found in '{file_name}' ({total} {unit}s)."

            first, last = 1, min(total, _DEFAULT_PAGES)
            if pages:
                match = _PAGE_RANGE.match(pages)
                if match is None:
                    return "Give 'pages' as one number ('7') or a range ('40-48')."

                first = int(match.group(1))
                last = int(match.group(2) or first)
                if first < 1 or last < first or first > total:
                    return f"'{file_name}' has {total} {unit}s: ask for {unit}s 1 to {total}."

                last = min(last, total, first + _MAX_PAGES_PER_CALL - 1)

            blocks = []
            length = 0
            for number in range(first, last + 1):
                text = document.page_text(number) or "(no text on this page)"
                if length + len(text) > _MAX_CHARACTERS and blocks:
                    last = number - 1
                    break

                text = text[:_MAX_CHARACTERS]
                blocks.append(f"[{unit} {number}]\n{text}")
                length += len(text)

            more = f" Ask for {unit}s {last + 1}-{total} to continue." if last < total else ""
            header = f"'{file_name}', {unit}s {first}-{last} of {total}.{more}"
            return header + "\n\n" + "\n\n".join(blocks)

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
