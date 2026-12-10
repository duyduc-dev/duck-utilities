"""The nodes of the graph and the progress steps shown for them."""

from src.agents.common.steps import AgentNode
from src.core.execution import ExecutionName


class Node(AgentNode, agent_id=ExecutionName.CHAT):
    REPLY = ("reply", "Write the reply")
