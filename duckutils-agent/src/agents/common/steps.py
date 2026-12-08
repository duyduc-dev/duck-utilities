from dataclasses import dataclass
from enum import Enum
from typing import ClassVar


@dataclass(frozen=True)
class Step:
    """A progress step. Two levels:
    - main step: id = agent name          (e.g. "example")
    - sub step : id = "<agent>.<step>"    (e.g. "example.write")
    """

    id: str
    label: str
    children: tuple["Step", ...] = ()

    @property
    def parent_id(self) -> str | None:
        return self.id.rsplit(".", 1)[0] if "." in self.id else None

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "label": self.label,
            "children": [c.to_dict() for c in self.children],
        }


def steps_to_dicts(steps) -> list[dict]:
    return [s.to_dict() for s in steps]


class AgentNode(str, Enum):
    """Base class for the node names of one agent: declare each name ONCE.

        class Node(AgentNode, agent_id="example"):
            UNDERSTAND = ("understand", "Extract key points")   # (graph node name, UI label)

    `Node.UNDERSTAND.value` is the LangGraph node name; `Node.UNDERSTAND.step` is the progress
    step ("example.understand") used for SSE events and the step tree. No magic strings elsewhere.
    """

    agent_id: ClassVar[str]
    label: str

    def __new__(cls, value: str, label: str) -> "AgentNode":
        obj = str.__new__(cls, value)
        obj._value_ = value
        obj.label = label
        return obj

    def __init_subclass__(cls, agent_id: str, **kwargs) -> None:
        super().__init_subclass__(**kwargs)
        cls.agent_id = agent_id

    @property
    def step(self) -> Step:
        return Step(f"{self.agent_id}.{self.value}", self.label)
