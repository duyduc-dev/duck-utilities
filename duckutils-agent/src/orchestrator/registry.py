"""Public entry points: register an AgentSpec directly, or a WorkflowSpec for composition."""

from src.agents.common.spec import AgentSpec
from src.core.exceptions import UnknownWorkflowError
from src.core.execution import ExecutionName
from src.workflows.base import WorkflowSpec
from src.workflows.chat.graph import CHAT_WORKFLOW
from src.workflows.pdf_to_word.graph import PDF_TO_WORD_WORKFLOW
from src.workflows.pdf_translation.graph import PDF_TRANSLATION_WORKFLOW

ExecutionSpec = AgentSpec | WorkflowSpec
EXECUTIONS: dict[str, ExecutionSpec] = {
    spec.name: spec for spec in (PDF_TRANSLATION_WORKFLOW, PDF_TO_WORD_WORKFLOW, CHAT_WORKFLOW)
}
if set(EXECUTIONS) != set(ExecutionName):
    raise RuntimeError(
        "ExecutionName and the execution registry must contain the same public names"
    )


def get_execution(name: str) -> ExecutionSpec:
    try:
        return EXECUTIONS[name]
    except KeyError:
        raise UnknownWorkflowError(
            f"Workflow/agent '{name}' does not exist. Available: {sorted(EXECUTIONS)}"
        ) from None
