"""Tools a model can call, looked up by name."""

from typing import Iterable

from langchain_core.tools import BaseTool

from src.core.exceptions import ToolNotFoundError

_REGISTRY: dict[str, BaseTool] = {}


def register(tool_obj: BaseTool) -> BaseTool:
    """Use as a decorator: place @register ABOVE @tool."""
    _REGISTRY[tool_obj.name] = tool_obj
    return tool_obj


def get_tools(names: Iterable[str]) -> list[BaseTool]:
    import src.tools  # noqa: F401 - import and register the available tools

    tools = []
    for name in names:
        if name not in _REGISTRY:
            raise ToolNotFoundError(
                f"Tool '{name}' is not registered. Available: {sorted(_REGISTRY)}"
            )
        tools.append(_REGISTRY[name])
    return tools
