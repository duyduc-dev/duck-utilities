"""Input accepted by the agent."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class PdfTranslationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # Local mode: provide local_path directly
    local_path: str | None = Field(
        default=None,
        description="Local file path (local mode)",
    )
    # api mode: bucket + path in the backend storage
    source_bucket: str | None = Field(
        default=None,
        description="Source bucket name or id",
    )
    source_path: str | None = Field(
        default=None,
        description="Source PDF file path in bucket",
    )
    source_language: str = Field(
        default="auto",
        max_length=10,
        description="Source language code (e.g., 'en', 'vi', 'auto')",
    )
    target_language: str = Field(
        min_length=1,
        max_length=10,
        description="Target language code (e.g., 'vi', 'en', 'fr')",
    )
    target_bucket: str = Field(
        min_length=1,
        description="Target bucket name or id",
    )
    target_path: str = Field(
        min_length=1,
        description="Target PDF file path in bucket",
    )
    retry_of: str | None = Field(
        default=None,
        pattern=r"^[A-Za-z0-9_-]{1,64}$",
        description="thread_id of a failed or cancelled run: reuse the pages it already translated",
    )
    options: dict[str, Any] = Field(
        default_factory=dict,
        description="Additional options",
    )
