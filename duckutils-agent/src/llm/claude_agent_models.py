"""The Claude agent models: the user picks one, and a Claude agent (Claude Code, headless) answers.

They are not in the model catalog and never reach a provider. They are offered only while the
backend flag claude_agent is on. `alias` is what `claude --model` takes.
"""

from dataclasses import dataclass

CLAUDE_AGENT_PREFIX = "claude/"


@dataclass(frozen=True)
class ClaudeAgentModel:
    id: str
    display_name: str
    alias: str
    description: str


CLAUDE_AGENT_MODELS = (
    ClaudeAgentModel(
        id="claude/claude-opus",
        display_name="Claude Opus (agent)",
        alias="opus",
        description="Claude agent · strongest, for hard problems",
    ),
    ClaudeAgentModel(
        id="claude/claude-sonnet",
        display_name="Claude Sonnet (agent)",
        alias="sonnet",
        description="Claude agent · balanced",
    ),
    ClaudeAgentModel(
        id="claude/claude-haiku",
        display_name="Claude Haiku (agent)",
        alias="haiku",
        description="Claude agent · light and fast",
    ),
)


def claude_agent_model(model_id: str | None) -> ClaudeAgentModel | None:
    """The Claude agent model of this id, or None for any other model."""
    return next((model for model in CLAUDE_AGENT_MODELS if model.id == model_id), None)
