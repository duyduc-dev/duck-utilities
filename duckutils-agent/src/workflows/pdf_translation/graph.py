"""PDF Translation Workflow - Translate PDF while preserving layout."""
from typing import Any
from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field

from src.agents.common.agent_node import agent_node
from src.agents.common.deps import AppDeps
from src.agents.common.graph import chain
from src.agents.common.state import WorkflowState
from src.agents.pdf_translation.agent import PDF_TRANSLATION_AGENT
from src.core.execution import ExecutionName
from src.workflows.base import WorkflowSpec


class PdfTranslationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # Local mode: provide local_path directly
    local_path: str | None = Field(default=None, description="Local file path (alternative to S3)")
    # S3 mode: provide bucket + path
    source_bucket: str | None = Field(default=None, description="Source S3 bucket name")
    source_path: str | None = Field(default=None, description="Source PDF file path in bucket")
    source_language: str = Field(default="auto", max_length=10, description="Source language code (e.g., 'en', 'vi', 'auto')")
    target_language: str = Field(min_length=1, max_length=10, description="Target language code (e.g., 'vi', 'en', 'fr')")
    target_bucket: str = Field(min_length=1, description="Target S3 bucket name")
    target_path: str = Field(min_length=1, description="Target PDF file path in bucket")
    retry_of: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
        description="run_id of a failed or cancelled run: reuse the pages it already translated",
    )
    options: dict[str, Any] = Field(default_factory=dict, description="Additional options")


def _pdf_translation_input(state: WorkflowState) -> dict:
    payload = state["payload"]
    return {
        "message": state["message"],
        "user_id": state.get("user_id"),
        "run_id": state["run_id"],
        "local_path": payload.get("local_path"),
        "source_bucket": payload.get("source_bucket"),
        "source_path": payload.get("source_path"),
        "source_language": payload.get("source_language", "auto"),
        "target_language": payload["target_language"],
        "target_bucket": payload["target_bucket"],
        "target_path": payload["target_path"],
        "options": payload.get("options", {}),
        "retry_of": payload.get("retry_of"),
    }


def build_graph(deps: AppDeps):
    return chain(WorkflowState, {
        PDF_TRANSLATION_AGENT.name: agent_node(PDF_TRANSLATION_AGENT, _pdf_translation_input, deps),
    }).compile()


def public_results(results: dict) -> dict:
    translation = results.get(PDF_TRANSLATION_AGENT.name) or {}
    return {
        "status": translation.get("status"),
        "source_bucket": translation.get("source_bucket"),
        "source_path": translation.get("source_path"),
        "target_bucket": translation.get("target_bucket"),
        "target_path": translation.get("target_path"),
        "source_language": translation.get("source_language"),
        "target_language": translation.get("target_language"),
        "pages_translated": translation.get("pages_translated"),
        "download_url": translation.get("download_url"),
        "error": translation.get("error"),
    }


PDF_TRANSLATION_WORKFLOW = WorkflowSpec(
    name=ExecutionName.PDF_TRANSLATION,
    label="PDF Translation",
    description="Translate a PDF document from one language to another while preserving layout using S3-compatible storage",
    agents=(PDF_TRANSLATION_AGENT,),
    build_graph=build_graph,
    public_results=public_results,
    input_model=PdfTranslationPayload,
    input_mode="file",
)