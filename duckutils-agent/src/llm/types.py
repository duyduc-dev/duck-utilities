"""LLM types and enums"""

from enum import Enum
from typing import Annotated, Any, Dict, List, Literal, Optional, Union
from pydantic import BaseModel, Field


class ModelProvider(str, Enum):
    """Supported LLM providers"""

    FREE_CLAUDE_CODE = "free_claude_code"
    OPENAI_COMPATIBLE = "openai_compatible"


class ModelType(str, Enum):
    """Model types"""

    CHAT = "chat"
    EMBEDDING = "embedding"
    VISION = "vision"


class ModelConfig(BaseModel):
    """Configuration for a single model"""

    provider: ModelProvider
    model: str
    base_url: Optional[str] = None
    api_key: Optional[str] = None
    temperature: float = 0.0
    max_tokens: Optional[int] = None
    timeout_seconds: int = 120
    max_retries: int = 3
    extra_params: Dict[str, Any] = Field(default_factory=dict)


class TextPart(BaseModel):
    """A piece of text in a message made of parts"""

    type: Literal["text"] = "text"
    text: str


class ImagePart(BaseModel):
    """An image in a message made of parts: base64 data and its media type"""

    type: Literal["image"] = "image"
    media_type: str  # image/png, image/jpeg, ...
    data: str  # base64, no "data:" prefix


ContentPart = Annotated[Union[TextPart, ImagePart], Field(discriminator="type")]


def content_text(content: "str | List[ContentPart]") -> str:
    """The text of a message content; images leave no text."""
    if isinstance(content, str):
        return content
    return "\n\n".join(part.text for part in content if isinstance(part, TextPart))


class ChatMessage(BaseModel):
    """Chat message. `content` is a string, or a list of text and image parts."""

    role: str  # system, user, assistant, tool
    content: Union[str, List[ContentPart]]
    name: Optional[str] = None
    tool_calls: Optional[List[Dict[str, Any]]] = None
    tool_call_id: Optional[str] = None


class ChatCompletionRequest(BaseModel):
    """Chat completion request"""

    model: str
    messages: List[ChatMessage]
    temperature: float = 0.0
    max_tokens: Optional[int] = None
    stream: bool = False
    tools: Optional[List[Dict[str, Any]]] = None
    tool_choice: Optional[str] = None
    extra_params: Dict[str, Any] = Field(default_factory=dict)


class ChatCompletionResponse(BaseModel):
    """Chat completion response"""

    id: str
    model: str
    choices: List[Dict[str, Any]]
    usage: Optional[Dict[str, int]] = None
    created: int
    object: str = "chat.completion"


class EmbeddingRequest(BaseModel):
    """Embedding request"""

    model: str
    input: List[str]
    encoding_format: str = "float"
    dimensions: Optional[int] = None


class EmbeddingResponse(BaseModel):
    """Embedding response"""

    object: str = "list"
    data: List[Dict[str, Any]]
    model: str
    usage: Dict[str, int]
