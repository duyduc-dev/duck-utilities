"""LLM types and enums"""

from enum import Enum
from typing import Any, Dict, List, Optional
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


class ChatMessage(BaseModel):
    """Chat message"""

    role: str  # system, user, assistant, tool
    content: str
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
