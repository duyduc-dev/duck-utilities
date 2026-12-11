"""Turns the files attached to chat messages into what the model can read.

Images become image parts; files become text blocks labelled with the file name. A file that
cannot be read gives the model a note instead of failing the reply.
"""

import asyncio
import base64

import pymupdf

from src.core.logging import get_logger
from src.llm.types import ChatMessage, ContentPart, ImagePart, TextPart
from src.services.file_content_service import FileContentService

logger = get_logger(__name__)

MAX_FILE_CHARACTERS = 60_000
MAX_TOTAL_CHARACTERS = 120_000
MAX_IMAGE_BYTES = 5 * 1024 * 1024
# with read_attachment, a file longer than this is sent as a preview and the model reads the rest
PREVIEW_THRESHOLD_CHARACTERS = 15_000
PREVIEW_CHARACTERS = 4_000
_IMAGE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp"}
_IMAGE_EXTENSIONS = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
}
_TEXT_EXTENSIONS = {"txt", "md", "markdown", "csv"}


class ChatAttachmentReader:
    """Call from outside: messages. The text budget is shared by the files of one request."""

    def __init__(self, files: FileContentService):
        self.files = files

    async def messages(
        self,
        turns: list[dict],
        system: str,
        can_read_more: bool = False,
    ) -> list[ChatMessage]:
        """The system prompt and the turns as chat messages, with their attachments read.

        The newest messages are read first, so they get the text budget before older ones.
        `can_read_more`: the model has the read_attachment tool, so a long file is sent as a
        preview, and a scanned PDF is left for the tool to read with OCR.
        """
        budget = [MAX_TOTAL_CHARACTERS]
        contents: list[str | list[ContentPart]] = []
        for turn in reversed(turns):
            contents.append(await self._content(turn, budget, can_read_more))
        contents.reverse()
        return [
            ChatMessage(role="system", content=system),
            *(ChatMessage(role=t["role"], content=c) for t, c in zip(turns, contents)),
        ]

    async def _content(
        self,
        turn: dict,
        budget: list[int],
        can_read_more: bool,
    ) -> str | list[ContentPart]:
        attachments = turn.get("attachments") or []
        if not attachments:
            return turn["content"]
        parts: list[ContentPart] = []
        for attachment in attachments:
            parts.extend(await self._read(_as_dict(attachment), budget, can_read_more))
        parts.append(TextPart(text=turn["content"]))  # images first, then the question
        return parts

    async def _read(
        self,
        attachment: dict,
        budget: list[int],
        can_read_more: bool,
    ) -> list[ContentPart]:
        name = attachment["file_name"]
        try:
            data = await self.files.read_bytes(attachment["path"], bucket=attachment["bucket"])
            if attachment["kind"] == "image":
                return self._image(name, attachment.get("content_type", ""), data)
            text = self._file_text(
                name,
                attachment.get("content_type", ""),
                data,
                budget,
                can_read_more,
            )
            return [TextPart(text=text)]
        except Exception as exc:  # the reply goes on without this file
            logger.warning("chat_attachment_unreadable", error=type(exc).__name__)
            return [_note(name, "it could not be read")]

    def _image(self, name: str, content_type: str, data: bytes) -> list[ContentPart]:
        media_type = content_type.split(";")[0].strip().lower()
        media_type = (
            media_type
            if media_type in _IMAGE_TYPES
            else _IMAGE_EXTENSIONS.get(_extension(name), "")
        )
        if not media_type:
            return [_note(name, "this image format is not supported")]
        if len(data) > MAX_IMAGE_BYTES:
            return [_note(name, f"the image is larger than {MAX_IMAGE_BYTES // (1024 * 1024)} MB")]
        return [
            TextPart(text=f'[Attached image: "{name}"]'),
            ImagePart(media_type=media_type, data=base64.b64encode(data).decode("ascii")),
        ]

    def _file_text(
        self,
        name: str,
        content_type: str,
        data: bytes,
        budget: list[int],
        can_read_more: bool,
    ) -> str:
        extension = _extension(name)
        if extension == "pdf" or content_type.startswith("application/pdf"):
            text = _pdf_text(data)
        elif extension in _TEXT_EXTENSIONS or content_type.startswith("text/"):
            text = data.decode("utf-8", errors="replace")
        else:
            return _note(name, "this file type cannot be read").text
        text = text.strip()
        if not text:
            if can_read_more and extension == "pdf":
                return _note(
                    name, "it has no text layer (a scan): call read_attachment to read it with OCR"
                ).text
            return _note(name, "it has no text to read").text

        limit = min(MAX_FILE_CHARACTERS, budget[0])
        if limit <= 0:
            return _note(name, "the text limit of this request was reached").text

        # a long file: a preview now, the rest through read_attachment when the model needs it
        is_long = len(text) > PREVIEW_THRESHOLD_CHARACTERS
        if can_read_more and is_long:
            shown = text[: min(PREVIEW_CHARACTERS, limit)]
            budget[0] -= len(shown)
            cut = (
                f"\n[Preview: the first {len(shown):,} of {len(text):,} characters. "
                f'Call read_attachment with file_name "{name}" to read pages or search it.]'
            )
            return f'[Attached file: "{name}"]\n{shown}{cut}\n[End of preview: "{name}"]'

        shown = text[:limit]
        budget[0] -= len(shown)
        cut = (
            f"\n[Cut: {len(text) - limit:,} more characters of this file are not shown]"
            if len(text) > limit
            else ""
        )
        return f'[Attached file: "{name}"]\n{shown}{cut}\n[End of file: "{name}"]'


def _pdf_text(data: bytes) -> str:
    with pymupdf.open(stream=data, filetype="pdf") as document:
        return "\n\n".join(page.get_text() for page in document)


def _note(name: str, reason: str) -> TextPart:
    return TextPart(text=f'[Attached file "{name}" was not read: {reason}.]')


def _extension(name: str) -> str:
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def _as_dict(attachment) -> dict:
    return attachment if isinstance(attachment, dict) else attachment.model_dump()
