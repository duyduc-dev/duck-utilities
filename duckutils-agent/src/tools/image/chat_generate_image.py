"""generate_image for the chat: draws a picture from a text prompt and attaches it to the reply.

It needs the run to deliver the file, so it is built for each run and is not in the registry.
The picture comes from the Pollinations image API (Flux), which is free and needs no key. It is
saved in the chat attachments bucket and reported through `on_file`, so the user sees it on the
reply.

Without a key the service allows one picture every 45 seconds per IP address, and a picture of at
most 768x768 pixels in area. Past the limit it answers 402 with a Retry-After header.
"""

import asyncio
import random
import re
import uuid
from typing import Callable, Literal
from urllib.parse import quote

import httpx
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.core.config import Settings
from src.services.file_content_service import FileContentService

# the bucket of the backend's chat attachments (ConversationAttachmentService.BUCKET)
_CHAT_BUCKET = "chat-attachments"
_MAX_IMAGE_BYTES = 10_000_000
# the free service caps the area at 768x768
_SIZES = {
    "square": (768, 768),
    "landscape": (1024, 576),
    "portrait": (576, 1024),
}
_RATE_LIMIT_STATUSES = (402, 429)
_ATTEMPTS = 2
_MAX_WAIT_SECONDS = 60
_FILE_NAME_MAX_CHARACTERS = 40
PROMPT_MAX_CHARACTERS = 1000


class GenerateImageInput(BaseModel):
    prompt: str = Field(
        min_length=3,
        max_length=PROMPT_MAX_CHARACTERS,
        description=(
            "A detailed description of the picture, in English: the subject, the style, the "
            "lighting and the mood"
        ),
    )
    shape: Literal["square", "landscape", "portrait"] = Field(
        default="square",
        description="Shape of the picture",
    )


class ChatGenerateImageTool(BaseTool):
    name: str = "generate_image"
    description: str = (
        "Draw a picture from a text description. Use it when the user asks you to create, draw, "
        "design or generate an image. The picture is shown to the user with your reply, so do "
        "not write a link to it. Write the prompt in English, even when the user does not."
    )
    args_schema: type[BaseModel] = GenerateImageInput
    # room for a refusal at the free limit, the wait of up to a minute, and then the picture
    metadata: dict = {"timeout_seconds": 200}
    settings: Settings
    files: FileContentService
    on_file: Callable[[dict], None]  # called with the file made for the user

    async def _arun(self, prompt: str, shape: str = "square") -> dict | str:
        width, height = _SIZES[shape]
        url = f"{self.settings.image_generation_url.rstrip('/')}/{quote(prompt, safe='')}"

        headers = {}
        if self.settings.image_generation_api_key:
            headers["Authorization"] = f"Bearer {self.settings.image_generation_api_key}"

        try:
            async with httpx.AsyncClient(
                timeout=self.settings.image_generation_timeout_seconds,
                follow_redirects=True,
                headers=headers,
            ) as client:
                for attempt in range(_ATTEMPTS):
                    response = await client.get(
                        url,
                        params={
                            "model": self.settings.image_generation_model,
                            "width": width,
                            "height": height,
                            "seed": random.randint(0, 2**31 - 1),
                            "nologo": "true",
                            "safe": "true",
                        },
                    )

                    # the free limit: wait for the next free slot once, then give up
                    is_limited = response.status_code in _RATE_LIMIT_STATUSES
                    is_last_attempt = attempt == _ATTEMPTS - 1
                    if not is_limited or is_last_attempt:
                        break

                    retry_after = response.headers.get("retry-after", "")
                    wait = int(retry_after) + 1 if retry_after.isdigit() else _MAX_WAIT_SECONDS
                    await asyncio.sleep(min(wait, _MAX_WAIT_SECONDS))
        except httpx.HTTPError as exc:
            return (
                f"The image service is not reachable: {str(exc) or type(exc).__name__}. Try again."
            )

        if response.status_code in _RATE_LIMIT_STATUSES:
            return (
                "The free image limit is reached (one picture every 45 seconds). "
                "Ask the user to try again in a minute."
            )

        if response.is_error:
            return f"The image service answered HTTP {response.status_code}. Try again later."

        content = response.content
        if len(content) > _MAX_IMAGE_BYTES:
            return "The image is too large."

        # the bytes decide the type, not the header: the service can send an error page as 200
        if content.startswith(b"\xff\xd8\xff"):
            extension, content_type = "jpg", "image/jpeg"
        elif content.startswith(b"\x89PNG\r\n\x1a\n"):
            extension, content_type = "png", "image/png"
        elif content[:4] == b"RIFF" and content[8:12] == b"WEBP":
            extension, content_type = "webp", "image/webp"
        else:
            return "The image service did not return a picture. Try a different prompt."

        # no folders in the name: the backend upload refuses "/"
        path = f"{uuid.uuid4()}.{extension}"
        try:
            await self.files.upload(
                content,
                bucket=_CHAT_BUCKET,
                name=path,
                content_type=content_type,
            )
        except Exception as exc:
            return f"The picture was made but could not be saved: {str(exc) or type(exc).__name__}."

        words = re.sub(r"[^a-z0-9]+", "-", prompt.lower()).strip("-")
        file_name = f"{words[:_FILE_NAME_MAX_CHARACTERS].strip('-') or 'image'}.{extension}"
        self.on_file(
            {
                "file_name": file_name,
                "path": path,
                "content_type": content_type,
            }
        )
        return {
            "status": "completed",
            "note": "The picture is attached to this reply. Do not write a link to it.",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
