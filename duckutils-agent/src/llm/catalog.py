"""Model catalog - manages LLM model configurations and resolves models for runs.

This follows the utiad-agent pattern where models are resolved from configuration
and environment fallbacks, with caching support.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Dict, List, Optional

from pydantic import SecretStr

from ..core.config import get_settings
from .claude_agent_models import CLAUDE_AGENT_PREFIX
from .fcc_admin import FccAdminClient
from .providers import PROVIDER_BUILDERS

logger = logging.getLogger(__name__)

ENV_MODEL_ID = "env"  # ID of the fallback model

# The models the user picks from, strongest first, as (id, display name, admin setting it needs,
# description shown under the name). The id is also the model sent to free-claude-code, which routes
# it by the word in it (sonnet, fable, opus, haiku) to what its admin page sets for that tier.
_FCC_MODELS = (
    ("duckutils-fable", "Duck Max", "MODEL_FABLE", "Strongest · hardest problems and deep analysis"),
    ("duckutils-opus", "Duck Pro", "MODEL_OPUS", "Very strong · complex tasks, code and long documents"),
    ("duckutils-sonnet", "Duck", None, "Balanced · everyday questions and study"),
    ("duckutils-haiku", "Duck Mini", "MODEL_HAIKU", "Light and fast · quick, simple questions"),
)
_DEFAULT_FCC_ID = "duckutils-sonnet"  # needs no setting, so it is always offered
# ids a client may still have stored: when they are not offered, they mean the default
_STORED_IDS = frozenset({"free-claude-code-default", *(row[0] for row in _FCC_MODELS)})
_FCC_TTL_SECONDS = 60


@dataclass(frozen=True)
class ModelInfo:
    """A usable model configuration. `api_key` is masked in repr/logs."""

    id: str  # Unique identifier for this model config
    name: str  # Exact model string sent to provider API
    provider: str  # Key of PROVIDER_BUILDERS (e.g., "openai", "free_claude_code")
    api_key: SecretStr = field(repr=False)
    base_url: Optional[str] = None
    source: str = "config"  # "config" | "env" | "db"
    display_name: Optional[str] = None
    description: str = ""  # shown to users under the name
    context_window: Optional[int] = None
    max_input_tokens: Optional[int] = None
    max_output_tokens: Optional[int] = None
    supports_tools: bool = False
    supports_vision: bool = False  # reads pictures; a model not known to is treated as text-only
    supports_streaming: bool = True
    rpm: Optional[int] = None  # Rate limits of the active key; None = unknown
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
        load_models: Optional[Callable[[], Awaitable[List[ModelInfo]]]] = None,
        default_id: Optional[str] = None,
    ) -> None:
        if fallback is not None and fallback.provider.lower() not in PROVIDER_BUILDERS:
            raise ValueError(
                f"Fallback provider '{fallback.provider}' is not supported. "
                f"Supported: {sorted(PROVIDER_BUILDERS)}"
            )
        self._ttl = ttl_seconds
        self._fallback = fallback
        self._additional_models = additional_models or []
        self._load_models = load_models  # models that can change while the app runs
        self._default_id = default_id  # None: the first model
        self._cache: tuple[float, List[ModelInfo]] | None = None
        self._lock = asyncio.Lock()

    @classmethod
    def from_settings(cls) -> "ModelCatalog":
        """Create catalog from application settings."""
        settings = get_settings()

        provider = settings.llm_fallback_provider.strip() if settings.llm_fallback_provider else ""
        name = settings.llm_fallback_model.strip() if settings.llm_fallback_model else ""
        key = (
            settings.llm_fallback_api_key.get_secret_value().strip()
            if settings.llm_fallback_api_key
            else ""
        )

        # the fallback from the environment, only when all three are set
        fallback = None
        if provider and name and key:
            provider = provider.lower()
            base_url = (
                settings.llm_fallback_base_url.strip() if settings.llm_fallback_base_url else None
            )
            if provider in {"azure_openai", "eaf_gateway"} and not base_url:
                raise ValueError(f"LLM_FALLBACK_BASE_URL is required for provider '{provider}'")

            fallback = ModelInfo(
                id=ENV_MODEL_ID,
                name=name,
                provider=provider,
                api_key=SecretStr(key),
                base_url=base_url,
                source="env",
                display_name=f"{name} (env fallback)",
                supports_vision=name in settings.chat_vision_model_names,
            )

        # the free-claude-code models are the choice when there is no fallback
        if fallback is not None:
            return cls(ttl_seconds=settings.llm_cache_ttl_seconds, fallback=fallback)

        admin = FccAdminClient(
            settings.free_claude_code_config_url or settings.free_claude_code_base_url
        )
        choices = [
            (
                needs,
                ModelInfo(
                    id=model_id,
                    name=model_id,
                    provider="free_claude_code",
                    api_key=SecretStr(settings.free_claude_code_api_key),
                    base_url=settings.free_claude_code_base_url,
                    source="config",
                    display_name=display_name,
                    description=description,
                    supports_streaming=True,
                    supports_tools=True,
                    supports_vision=model_id in settings.chat_vision_model_names,
                ),
            )
            for model_id, display_name, needs, description in _FCC_MODELS
        ]

        async def offered() -> List[ModelInfo]:
            keys = await admin.set_model_keys()
            return [info for needs, info in choices if needs is None or needs in keys]

        return cls(
            ttl_seconds=_FCC_TTL_SECONDS, load_models=offered, default_id=_DEFAULT_FCC_ID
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
        3. The default model, else the first one (fallback or additional)
        """
        models = await self.models(force=force)

        model_id = self._current_id(model_id, {m.id for m in models})

        if model_id:
            for m in models:
                if m.id == str(model_id):
                    return m
            raise ValueError(f"Model '{model_id}' does not exist or is unavailable")

        if preferred_model:
            for m in models:
                if m.name == preferred_model:
                    return m

        if not models:
            raise ValueError("No usable model: no configured models and no fallback")

        return next((m for m in models if m.id == self._default_id), models[0])

    async def models(self, *, force: bool = False) -> List[ModelInfo]:
        """Get all available models."""
        if not force and self._fresh():
            return self._cache[1]  # type: ignore[index]

        async with self._lock:
            if not force and self._fresh():
                return self._cache[1]  # type: ignore[index]

            # the fallback first, then the others
            models = [self._fallback] if self._fallback else []
            models.extend(self._additional_models)
            if self._load_models:
                models.extend(await self._load_models())
            logger.debug("Loaded %d models", len(models))

            self._cache = (time.monotonic(), models)
            return models

    @staticmethod
    def _current_id(model_id: Optional[str], offered: set[str]) -> Optional[str]:
        """`model_id`, or None (the default) for a stored id that is not offered now."""
        # a Claude agent model is not in this catalog: the reply service routes it, else it is the default
        if model_id and model_id.startswith(CLAUDE_AGENT_PREFIX):
            logger.warning("%s is a Claude agent model: using the default model", model_id)
            return None

        if model_id in _STORED_IDS and model_id not in offered and _DEFAULT_FCC_ID in offered:
            return None
        return model_id

    def _fresh(self) -> bool:
        return self._cache is not None and (time.monotonic() - self._cache[0]) < self._ttl

    async def for_run(
        self,
        model_id: Optional[str] = None,
    ) -> RunModels:
        """Get models prepared for a run."""
        models_list = await self.models()
        models_dict = {info.id: info for info in models_list}

        model_id = self._current_id(model_id, set(models_dict))

        if model_id and model_id not in models_dict:
            raise ValueError(f"Requested model '{model_id}' is not available")

        return RunModels(models_dict, model_id or self._default_id)
