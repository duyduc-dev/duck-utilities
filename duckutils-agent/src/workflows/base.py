"""Base workflow specification."""
from dataclasses import dataclass
from typing import Any, Callable, ClassVar, Literal

from pydantic import BaseModel

from src.agents.common.spec import AgentSpec
from src.agents.common.steps import Step
from src.core.payloads import validate_payload


@dataclass(frozen=True)
class WorkflowSpec:
    """A workflow = one use case: it assembles agents (one or more) in order.

    A workflow holds no agent business logic; it only wires agents together and maps data between them.
    """

    name: str
    label: str
    description: str                       # the intent router reads this description to choose a workflow
    agents: tuple[AgentSpec, ...]
    build_graph: Callable[[Any], Any]      # (deps: AppDeps) -> compiled graph (shares WorkflowState)
    input_model: type[BaseModel] | None = None   # shape of the request `payload`; None = no payload
    public_results: Callable[[dict], dict] | None = None  # results -> what `run_completed` sends; None = everything
    requires_llm: bool = True
    input_mode: Literal["chat", "file"] = "chat"
    kind: ClassVar[str] = "workflow"

    @property
    def steps(self) -> tuple[Step, ...]:
        """Step tree of the workflow: main step = each agent, sub step = the steps inside an agent."""
        return tuple(a.step for a in self.agents)

    def validate_payload(self, payload: dict) -> dict:
        """Check `payload` against `input_model`; return it normalized (defaults applied)."""
        return validate_payload(self.name, self.input_model, payload)