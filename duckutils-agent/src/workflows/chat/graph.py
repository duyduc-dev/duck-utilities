"""Chat Workflow - answer a message of a conversation.

It is run by ChatRunService, not by ChatService: the history must not reach the checkpoints or
the run record's payload.
"""

from src.agents.chat.agent import CHAT_AGENT
from src.agents.chat.models import ChatPayload
from src.agents.common.agent_node import agent_node
from src.agents.common.deps import AppDeps
from src.agents.common.graph import chain
from src.agents.common.state import WorkflowState
from src.workflows.base import WorkflowSpec


def _chat_input(state: WorkflowState) -> dict:
    payload = state["payload"]
    return {
        "user_id": state.get("user_id"),
        "run_id": state["run_id"],
        "messages": payload["messages"],
        "model_id": payload.get("model_id"),
        "artifacts": payload.get("artifacts"),
        "memory": payload.get("memory"),
        "browser_connected": bool(payload.get("browser_connected")),
        "conversation_id": payload.get("conversation_id"),
    }


def build_graph(deps: AppDeps):
    return chain(
        WorkflowState,
        {
            CHAT_AGENT.name: agent_node(CHAT_AGENT, _chat_input, deps),
        },
    ).compile()


def public_results(results: dict) -> dict:
    return results.get(CHAT_AGENT.name) or {}


CHAT_WORKFLOW = WorkflowSpec(
    name=CHAT_AGENT.name,
    label=CHAT_AGENT.label,
    description=CHAT_AGENT.description,
    agents=(CHAT_AGENT,),
    build_graph=build_graph,
    public_results=public_results,
    input_model=ChatPayload,
)
