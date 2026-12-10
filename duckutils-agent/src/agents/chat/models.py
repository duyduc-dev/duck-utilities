"""Input accepted by the agent."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ChatTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str = Field(
        min_length=1,
        max_length=100_000,
    )


class ChatPayload(BaseModel):
    """The conversation so far. The last turn is the user message to answer."""

    model_config = ConfigDict(extra="forbid")
    messages: list[ChatTurn] = Field(
        min_length=1,
        max_length=500,
    )
    model_id: str | None = Field(
        default=None,
        max_length=64,
        description="A model id from GET /chat/models; empty = the agent's default",
    )

    @model_validator(mode="after")
    def last_turn_is_from_the_user(self):
        if self.messages[-1].role != "user":
            raise ValueError("the last message must be from the user")
        return self
