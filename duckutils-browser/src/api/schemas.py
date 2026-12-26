"""What the API accepts and gives."""

from typing import Literal

from pydantic import BaseModel, Field


class RenderRequest(BaseModel):
    url: str = Field(
        min_length=8,
        max_length=2000,
    )
    max_characters: int = Field(
        default=12000,
        ge=1000,
        le=40000,
    )


class RenderResponse(BaseModel):
    url: str
    title: str
    text: str
    truncated: bool


class PdfRequest(BaseModel):
    html: str = Field(
        min_length=1,
        max_length=8_000_000,
    )


class ImageRequest(BaseModel):
    code: str = Field(
        min_length=1,
        max_length=60_000,
    )
    format: Literal["svg", "html", "webgl"]
    width: int = Field(
        default=1024,
        ge=64,
        le=2048,
    )
    height: int = Field(
        default=1024,
        ge=64,
        le=2048,
    )
    transparent: bool = False


class ScreenshotRequest(BaseModel):
    url: str = Field(
        min_length=8,
        max_length=2000,
    )
    full_page: bool = False
    # a screen that starts this many pixels from the top; used instead of full_page
    offset: int | None = Field(
        default=None,
        ge=0,
        le=100_000,
    )
