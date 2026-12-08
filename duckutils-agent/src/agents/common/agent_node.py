from typing import Any, Callable

from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import tracked_node
from src.agents.common.spec import AgentSpec


def agent_node(spec: AgentSpec, build_input: Callable[[dict], dict[str, Any]], deps: Any = None):
    """Turn an agent into a workflow node.

    - build_input: maps workflow state -> agent input (adapter, lives in the workflow)
    - deps: the agent's own dependencies, passed to spec.build_graph
    - Emits the main step for the agent automatically; sub steps are emitted by the agent itself.
    - The agent's result is written to state["results"][spec.name].
    """
    graph = spec.build_graph(deps)

    @tracked_node(spec.step)
    async def node(state, config: RunnableConfig):
        configurable = config.get("configurable", {})
        selection = configurable.get("run_models")
        if spec.requires_llm and selection is not None:
            info = selection.select(spec.name)
            config = {
                **config,
                "configurable": {
                    **configurable,
                    "model_info": info,
                    "model_id": info.id,
                },
            }
        result = await graph.ainvoke(build_input(state), config)
        return {
            "results": {spec.name: {k: result.get(k) for k in spec.output_keys}},
            "steps": result.get("steps", {}),  # completed sub steps
        }

    return node
