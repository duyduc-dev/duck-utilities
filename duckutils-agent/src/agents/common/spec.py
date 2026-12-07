from dataclasses import dataclass
from typing import Any, Callable, ClassVar, Literal

from pydantic import BaseModel

from src.agents.common.steps import Step
from src.core.payloads import validate_payload


@dataclass(frozen=True)
class AgentSpec:
    """Describes a standalone agent that can be reused across workflows."""

    name: str                           # also the main step id and the key in state["results"]
    label: str
    build_graph: Callable[[Any], Any]   # (deps) -> compiled subgraph; deps = what the agent needs (storage, repo...)
    sub_steps: tuple[Step, ...]
    output_keys: tuple[str, ...]        # keys of the agent state exposed to the outside
    description: str = ""
    input_model: type[BaseModel] | None = None
    public_results: Callable[[dict], dict] | None = None
    requires_llm: bool = True
    input_mode: Literal["chat", "file"] = "chat"
    kind: ClassVar[str] = "agent"

    @property
    def step(self) -> Step:
        return Step(self.name, self.label, self.sub_steps)

    @property
    def steps(self) -> tuple[Step, ...]:
        return (self.step,)

    def validate_payload(self, payload: dict) -> dict:
        return validate_payload(self.name, self.input_model, payload)