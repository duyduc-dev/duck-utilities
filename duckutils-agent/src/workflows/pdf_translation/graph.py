"""PDF Translation Workflow - Translate PDF while preserving layout."""

from src.agents.common.agent_node import agent_node
from src.agents.common.deps import AppDeps
from src.agents.common.graph import chain
from src.agents.common.state import WorkflowState
from src.agents.pdf_translation.agent import PDF_TRANSLATION_AGENT
from src.agents.pdf_translation.models import PdfTranslationPayload
from src.core.execution import ExecutionName
from src.workflows.base import WorkflowSpec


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
    return chain(
        WorkflowState,
        {
            PDF_TRANSLATION_AGENT.name: agent_node(
                PDF_TRANSLATION_AGENT, _pdf_translation_input, deps
            ),
        },
    ).compile()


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
    description="Translate a PDF document from one language to another while preserving layout",
    agents=(PDF_TRANSLATION_AGENT,),
    build_graph=build_graph,
    public_results=public_results,
    input_model=PdfTranslationPayload,
    input_mode="file",
)
