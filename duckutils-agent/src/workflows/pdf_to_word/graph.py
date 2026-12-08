"""PDF to Word Workflow - Convert a PDF into an editable Word file."""

from src.agents.common.agent_node import agent_node
from src.agents.common.deps import AppDeps
from src.agents.common.graph import chain
from src.agents.common.state import WorkflowState
from src.agents.pdf_to_word.agent import PDF_TO_WORD_AGENT
from src.agents.pdf_to_word.models import PdfToWordPayload
from src.workflows.base import WorkflowSpec


def _pdf_to_word_input(state: WorkflowState) -> dict:
    payload = state["payload"]
    return {
        "message": state["message"],
        "user_id": state.get("user_id"),
        "run_id": state["run_id"],
        "local_path": payload.get("local_path"),
        "source_bucket": payload.get("source_bucket"),
        "source_path": payload.get("source_path"),
        "source_language": payload.get("source_language", "auto"),
        "target_bucket": payload["target_bucket"],
        "target_path": payload["target_path"],
    }


def build_graph(deps: AppDeps):
    return chain(
        WorkflowState,
        {
            PDF_TO_WORD_AGENT.name: agent_node(PDF_TO_WORD_AGENT, _pdf_to_word_input, deps),
        },
    ).compile()


def public_results(results: dict) -> dict:
    # the agent already returns only what callers may see
    return results.get(PDF_TO_WORD_AGENT.name) or {}


PDF_TO_WORD_WORKFLOW = WorkflowSpec(
    name=PDF_TO_WORD_AGENT.name,
    label=PDF_TO_WORD_AGENT.label,
    description=PDF_TO_WORD_AGENT.description,
    agents=(PDF_TO_WORD_AGENT,),
    build_graph=build_graph,
    public_results=public_results,
    input_model=PdfToWordPayload,
    requires_llm=False,
    input_mode="file",
)
