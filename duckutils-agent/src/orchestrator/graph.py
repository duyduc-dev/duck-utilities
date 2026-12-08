from langgraph.graph import END, START, StateGraph

from src.agents.common.agent_node import agent_node
from src.agents.common.spec import AgentSpec
from src.agents.common.state import WorkflowState
from src.orchestrator.registry import EXECUTIONS


def direct_agent_input(state: WorkflowState) -> dict:
    # Caller payload must never override host-provided identity or run metadata.
    return {
        **state.get("payload", {}),
        "message": state["message"],
        "user_id": state["user_id"],
        "run_id": state["run_id"],
    }


def build_orchestrator(checkpointer=None, store=None, deps=None):
    """START -> (explicit target or intent_router) -> agent/workflow -> END."""
    names = list(EXECUTIONS)
    g = StateGraph(WorkflowState)

    g.add_node("intent_router", intent_router_node)
    for name, spec in EXECUTIONS.items():
        node = (
            agent_node(spec, direct_agent_input, deps)
            if isinstance(spec, AgentSpec)
            else spec.build_graph(deps)
        )
        g.add_node(name, node)

    g.add_conditional_edges(START, entry_route, [*names, "intent_router"])
    g.add_conditional_edges("intent_router", after_router, names)
    for name in names:
        g.add_edge(name, END)

    return g.compile(checkpointer=checkpointer, store=store)


def intent_router_node(state: WorkflowState) -> dict:
    """Simple intent router - for now just pass through if workflow specified."""
    return state


def entry_route(state: WorkflowState) -> str:
    """Route to explicit workflow or intent router."""
    workflow = state.get("workflow")
    if workflow and workflow in EXECUTIONS:
        return workflow
    return "intent_router"


def after_router(state: WorkflowState) -> str:
    """After router - just return the workflow."""
    return state.get("workflow", "pdf_translation")
