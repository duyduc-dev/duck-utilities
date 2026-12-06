"""Model catalog - manages LLM model configurations and resolves models for runs.

This follows the utiad-agent pattern where models are resolved from configuration
and environment fallbacks, with caching support.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

from pydantic import SecretStr

from ..core.config import get_settings
from .providers import PROVIDER_BUILDERS

logger = logging.getLogger(__name__)

ENV_MODEL_ID = "env"  # ID of the fallback model


@dataclass(frozen=True)
class ModelInfo:
    """A usable model configuration. `api_key` is masked in repr/logs."""

    id: str                      # Unique identifier for this model config
    name: str                    # Exact model string sent to provider API
    provider: str                # Key of PROVIDER_BUILDERS (e.g., "openai", "free_claude_code")
    api_key: SecretStr = field(repr=False)
    base_url: Optional[str] = None
    source: str = "config"       # "config" | "env" | "db"
    display_name: Optional[str] = None
    context_window: Optional[int] = None
    max_input_tokens: Optional[int] = None
    max_output_tokens: Optional[int] = None
    supports_tools: bool = False
    supports_streaming: bool = True
    rpm: Optional[int] = None    # Rate limits of the active key; None = unknown
    tpm: Optional[int] = None


@dataclass(frozen=True)
class RunModels:
    """Resolved models for a run."""
    models: Dict[str, ModelInfo]
    default_id: Optional[str] = None

    def get(self, model_id: Optional[str] = None) -> ModelInfo:
        """Get a model by ID, or the default."""
        if model_id and model_id in self.models:
            return self.models[model_id]
        if self.default_id and self.default_id in self.models:
            return self.models[self.default_id]
        if not self.models:
            raise ValueError("No usable model configured")
        return next(iter(self.models.values()))

    def router(self) -> ModelInfo:
        """Get the default model for routing."""
        return self.get(self.default_id)


class ModelCatalog:
    """Manages model configurations and resolves models for runs.

    Provides caching with TTL and supports environment fallback.
    """

    def __init__(
        self,
        *,
        ttl_seconds: int = 60,
        fallback: Optional[ModelInfo] = None,
        additional_models: Optional[List[ModelInfo]] = None,
    ) -> None:
        if fallback is not None and fallback.provider.lower() not in PROVIDER_BUILDERS:
            raise ValueError(
                f"Fallback provider '{fallback.provider}' is not supported. "
                f"Supported: {sorted(PROVIDER_BUILDERS)}"
            )
        self._ttl = ttl_seconds
        self._fallback = fallback
        self._additional_models = additional_models or []
        self._cache: tuple[float, List[ModelInfo]] | None = None
        self._lock = asyncio.Lock()

    @classmethod
    def from_settings(cls) -> "ModelCatalog":
        """Create catalog from application settings."""
        settings = get_settings()
        fallback = _fallback_from_settings(settings)

        # Add free-claude-code as default model if no fallback
        additional = []
        if fallback is None:
            additional.append(_free_claude_code_default(settings))

        return cls(
            ttl_seconds=settings.llm_cache_ttl_seconds,
            fallback=fallback,
            additional_models=additional,
        )

    def add_model(self, model: ModelInfo) -> None:
        """Add a model configuration (clears cache)."""
        self._additional_models.append(model)
        self._cache = None

    def remove_model(self, model_id: str) -> bool:
        """Remove a model configuration (clears cache)."""
        for i, m in enumerate(self._additional_models):
            if m.id == model_id:
                self._additional_models.pop(i)
                self._cache = None
                return True
        return False

    async def resolve(
        self,
        model_id: Optional[str] = None,
        preferred_model: Optional[str] = None,
        *,
        force: bool = False,
    ) -> ModelInfo:
        """Pick a model for use.

        Priority:
        1. Explicit model_id given by user
        2. Preferred model name (exact match to provider model name)
        3. First available model (fallback or additional)
        """
        models = await self.models(force=force)

        if model_id:
            for m in models:
                if m.id == str(model_id):
                    return m
            raise ValueError(
                f"Model '{model_id}' does not exist or is unavailable"
            )

        if preferred_model:
            for m in models:
                if m.name == preferred_model:
                    return m

        if not models:
            raise ValueError(
                "No usable model: no configured models and no fallback"
            )

        return models[0]

    async def models(self, *, force: bool = False) -> List[ModelInfo]:
        """Get all available models."""
        if not force and self._fresh():
            return self._cache[1]  # type: ignore[index]

        async with self._lock:
            if not force and self._fresh():
                return self._cache[1]  # type: ignore[index]

            models = await self._load()
            self._cache = (time.monotonic(), models)
            return models

    def _fresh(self) -> bool:
        return self._cache is not None and (time.monotonic() - self._cache[0]) < self._ttl

    async def _load(self) -> List[ModelInfo]:
        """Load all models from fallback and additional configs."""
        models = []

        # Add fallback first (if available)
        if self._fallback:
            models.append(self._fallback)

        # Add additional models
        models.extend(self._additional_models)

        logger.debug("Loaded %d models", len(models))
        return models

    async def for_run(
        self,
        model_id: Optional[str] = None,
    ) -> RunModels:
        """Get models prepared for a run."""
        models_list = await self.models()
        models_dict = {info.id: info for info in models_list}

        if model_id and model_id not in models_dict:
            raise ValueError(f"Requested model '{model_id}' is not available")

        return RunModels(models_dict, model_id)


def _fallback_from_settings(settings) -> Optional[ModelInfo]:
    """Create fallback ModelInfo from settings."""
    provider = settings.llm_fallback_provider.strip() if settings.llm_fallback_provider else ""
    name = settings.llm_fallback_model.strip() if settings.llm_fallback_model else ""
    key = settings.llm_fallback_api_key.get_secret_value().strip() if settings.llm_fallback_api_key else ""

    # Only create fallback if all three are properly set
    if not (provider and name and key):
        return None  # fallback not configured or incomplete

    provider = provider.lower()
    base_url = settings.llm_fallback_base_url.strip() if settings.llm_fallback_base_url else None

    if provider in {"azure_openai", "eaf_gateway"} and not base_url:
        raise ValueError(f"LLM_FALLBACK_BASE_URL is required for provider '{provider}'")

    return ModelInfo(
        id=ENV_MODEL_ID,
        name=name,
        provider=provider,
        api_key=SecretStr(key),
        base_url=base_url,
        source="env",
        display_name=f"{name} (env fallback)",
    )


def _free_claude_code_default(settings) -> ModelInfo:
    """Create default free-claude-code model from settings."""
    return ModelInfo(
        id="free-claude-code-default",
        name=settings.free_claude_code_model,
        provider="free_claude_code",
        api_key=SecretStr(settings.free_claude_code_api_key),
        base_url=settings.free_claude_code_base_url,
        source="config",
        display_name=f"{settings.free_claude_code_model} (free-claude-code)",
        supports_streaming=True,
        supports_tools=True,
    )