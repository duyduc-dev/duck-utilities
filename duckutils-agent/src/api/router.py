"""API router"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

from ..llm.factory import LLMFactory
from ..llm.types import ModelProvider, ChatCompletionRequest, ChatMessage

api_router = APIRouter()


class ChatRequest(BaseModel):
    """Chat request model"""
    message: str
    model: Optional[str] = None
    provider: Optional[str] = None
    temperature: float = 0.7
    max_tokens: int = 500


class ChatResponse(BaseModel):
    """Chat response model"""
    response: str
    model: str
    provider: str
    usage: Optional[dict] = None


@api_router.get("/health")
async def health_check() -> dict:
    """Health check endpoint"""
    return {"status": "ok", "service": "duckutils-agent"}


@api_router.get("/version")
async def version() -> dict:
    """Version endpoint"""
    from src import __version__
    return {"version": __version__}


@api_router.get("/providers")
async def list_providers() -> dict:
    """List available LLM providers"""
    return {
        "providers": [
            {"id": "free_claude_code", "name": "Free Claude Code"},
        ]
    }


@api_router.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest) -> ChatResponse:
    """Chat with LLM provider"""
    try:
        # Create factory instance
        factory = LLMFactory()

        # Get provider (uses catalog to resolve model)
        provider = await factory.get(
            model_id=request.model,
        )

        # Prepare request
        chat_request = ChatCompletionRequest(
            model=request.model or "claude-3-5-sonnet-20241022",
            messages=[
                ChatMessage(role="user", content=request.message)
            ],
            temperature=request.temperature,
            max_tokens=request.max_tokens,
        )

        # Execute
        response = await provider.chat_completion(chat_request)

        return ChatResponse(
            response=response.choices[0]["message"]["content"],
            model=response.model,
            provider="free_claude_code",
            usage=response.usage,
        )

    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid provider: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@api_router.get("/models/{provider}")
async def list_models(provider: str) -> dict:
    """List available models for a provider"""
    try:
        factory = LLMFactory()

        # Resolve provider from catalog
        provider_info = await factory.catalog.resolve(preferred_model=provider)
        llm_provider = await factory.get(info=provider_info)

        if hasattr(llm_provider, 'list_models'):
            models = await llm_provider.list_models()
            return {"provider": provider, "models": models}
        else:
            return {"provider": provider, "models": [], "error": "Provider does not support model listing"}

    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid provider: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))