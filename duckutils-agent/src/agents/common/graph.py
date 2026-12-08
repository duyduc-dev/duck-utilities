"""Helper to build a linear graph without writing edges."""

from typing import Any, Callable, Mapping

from langgraph.graph import START, StateGraph


def chain(state_schema: type, nodes: Mapping[Any, Callable]) -> StateGraph:
    """Run `nodes` one after the other, in the order of the mapping.

    Keys are node names (str or an AgentNode member). The first node is the entry point and the
    last one ends the graph. Returns the StateGraph: call `.compile()` on it.
    To branch, use `add_node` + `add_conditional_edges` instead; node functions do not change.
    """
    graph = StateGraph(state_schema)
    named = [(getattr(name, "value", name), fn) for name, fn in nodes.items()]
    graph.add_sequence(named)
    graph.add_edge(START, named[0][0])
    return graph
