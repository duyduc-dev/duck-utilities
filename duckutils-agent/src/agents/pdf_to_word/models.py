"""Input accepted by the agent."""

from pydantic import BaseModel, ConfigDict, Field


class PdfToWordPayload(BaseModel):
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
        description="Language of scanned pages, for OCR (e.g., 'en', 'vi'); 'auto' = English",
    )
    target_bucket: str = Field(
        min_length=1,
        description="Target bucket name or id",
    )
    target_path: str = Field(
        min_length=1,
        description="Target .docx file path in bucket",
    )
