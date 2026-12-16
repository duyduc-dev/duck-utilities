from typing import Annotated, TypedDict

from src.agents.common.state import merge_dict


class ChatState(TypedDict, total=False):
    """What the nodes of the chat agent pass on. Lives in memory only: no checkpoints."""

    # Input from workflow
    user_id: str
    run_id: str
    messages: list[dict]  # [{role, content}]
    model_id: str | None
    artifacts: dict | None  # the documents of the conversation, see ChatArtifacts
    memory: dict | None  # the user's instructions and memory documents, see ChatMemory
    conversation_id: str | None  # the conversation this message belongs to, when the caller says
    browser_connected: bool  # the caller can run browser requests on the user's own browser

    # Output
    finish_reason: str
    reply_characters: int

    # Steps
    steps: Annotated[dict[str, str], merge_dict]
