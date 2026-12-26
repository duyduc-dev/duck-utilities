"""generate_image for the chat: draws a picture from SVG, HTML or WebGL code and attaches it to the reply.

It needs the run to deliver the file, so it is built for each run and is not in the registry.
The model writes the code; the browser service (duckutils-browser) renders it to a PNG with the network
switched off (and scripts too, except in the closed WebGL mode). The PNG is saved in the chat attachments bucket and reported through `on_file`,
so the user sees it on the reply. For an SVG the source is attached too, so the user can download the
vector.
"""

import re
import uuid
from typing import Callable, Literal

import httpx
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.clients.browser_client import BrowserClient, BrowserServiceError
from src.core.config import Settings
from src.services.file_content_service import FileContentService

# the bucket of the backend's chat attachments (ConversationAttachmentService.BUCKET)
_CHAT_BUCKET = "chat-attachments"
CODE_MAX_CHARACTERS = 60_000
_MAX_SIDE = 2048
_MIN_SIDE = 64
_SIZES = {
    "square": (1024, 1024),
    "landscape": (1280, 720),
    "portrait": (720, 1280),
}
_FILE_NAME_MAX_CHARACTERS = 40


class GenerateImageInput(BaseModel):
    code: str = Field(
        min_length=10,
        max_length=CODE_MAX_CHARACTERS,
        description="The whole SVG (<svg xmlns=...> with a viewBox), or a self-contained HTML document (for webgl: a page with a script that draws once and calls done())",
    )
    format: Literal["svg", "html", "webgl"] = Field(
        default="svg",
        description="svg for a drawing; html for a layout-heavy poster (no scripts); webgl for 3D and shaders (one page that draws once and calls done()). No links to the network",
    )
    shape: Literal["square", "landscape", "portrait"] = Field(
        default="square",
        description="square 1024x1024, landscape 1280x720, portrait 720x1280. Ignored when width and height are given",
    )
    width: int | None = Field(
        default=None,
        ge=_MIN_SIDE,
        le=_MAX_SIDE,
        description="Custom width in pixels, with height",
    )
    height: int | None = Field(
        default=None,
        ge=_MIN_SIDE,
        le=_MAX_SIDE,
        description="Custom height in pixels, with width",
    )
    transparent: bool = Field(
        default=False,
        description="A transparent background (logos, icons) instead of white",
    )
    title: str = Field(
        default="",
        max_length=120,
        description="A short title of the picture, used for the file name",
    )


class ChatGenerateImageTool(BaseTool):
    name: str = "generate_image"
    description: str = "Draw a picture from code (SVG, HTML or WebGL) that you write; it is rendered to a PNG and shown to the user with your reply (no link needed). Load the 'image' skill first. If it returns an error, fix the code and call once more."
    args_schema: type[BaseModel] = GenerateImageInput
    # longer than the client's read timeout for WebGL (150 s: a render of up to 40 s that may wait for two others in
    # the service's queue), so the renderer's own error reaches the model first; the files are saved after it
    metadata: dict = {"timeout_seconds": 180}
    settings: Settings
    files: FileContentService
    on_file: Callable[[dict], None]  # called with the file made for the user
    transport: httpx.AsyncBaseTransport | None = None
    failures: int = 0

    async def _arun(
        self,
        code: str,
        format: str = "svg",
        shape: str = "square",
        width: int | None = None,
        height: int | None = None,
        transparent: bool = False,
        title: str = "",
    ) -> dict | str:
        if (width is None) != (height is None):
            return "Error: give both width and height, or neither (use shape)."

        if width is None:
            width, height = _SIZES[shape]

        try:
            content = await BrowserClient(self.settings, self.transport).image(
                code,
                format,
                width,
                height,
                transparent,
            )
        except BrowserServiceError as exc:
            self.failures += 1
            if self.failures >= 2:
                return f"Error: {exc} Do not try again: tell the user the picture could not be made."

            return f"Error: {exc} Fix the code and call generate_image once more."

        words = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
        base_name = words[:_FILE_NAME_MAX_CHARACTERS].strip("-") or "image"

        # no folders in the name: the backend upload refuses "/"
        png_path = f"{uuid.uuid4()}.png"
        files = [
            (content, png_path, f"{base_name}.png", "image/png"),
        ]
        if format == "svg":
            # the source too, so the user can keep the vector
            files.append((code.encode("utf-8"), f"{uuid.uuid4()}.svg", f"{base_name}.svg", "image/svg+xml"))

        saved = []
        for data, path, file_name, content_type in files:
            try:
                await self.files.upload(
                    data,
                    bucket=_CHAT_BUCKET,
                    name=path,
                    content_type=content_type,
                )
            except Exception as exc:
                # the picture is what matters: a lost SVG source does not fail the tool
                if content_type == "image/png":
                    return f"The picture was made but could not be saved: {str(exc) or type(exc).__name__}."
                continue

            saved.append(
                {
                    "file_name": file_name,
                    "path": path,
                    "content_type": content_type,
                }
            )

        for file in saved:
            self.on_file(file)

        return {
            "status": "completed",
            "note": "The picture is attached to this reply. Do not write a link to it.",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
