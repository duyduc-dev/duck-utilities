"""LLM Factory - creates providers based on model configuration using catalog pattern."""

from __future__ import annotations

import logging
from typing import Dict, Optional

from .catalog import ModelCatalog, ModelInfo, RunModels
from .providers import PROVIDER_BUILDERS, BaseLLMProvider

logger = logging.getLogger(__name__)

_MAX_CACHED_CLIENTS = 32


class LLMFactory:
    """Factory for creating LLM providers using ModelCatalog pattern.

    Similar to utiad-agent: resolves models through catalog, builds clients
    from registered builders, and caches them.
    """

    def __init__(
        self,
        catalog: Optional[ModelCatalog] = None,
        *,
        timeout_seconds: float = 120.0,
        max_retries: int = 3,
    ) -> None:
        self._catalog = catalog or ModelCatalog.from_settings()
        self._timeout = timeout_seconds
        self._max_retries = max_retries
        self._clients: Dict[str, BaseLLMProvider] = {}

    async def prepare_run(
        self,
        model_id: Optional[str] = None,
    ) -> RunModels:
        """Prepare models for a run and pre-warm the default client."""
        selection = await self._catalog.for_run(model_id)
        await self.get(info=selection.router())
        return selection

    async def get(
        self,
        *,
        model_id: Optional[str] = None,
        preferred_model: Optional[str] = None,
        info: Optional[ModelInfo] = None,
    ) -> BaseLLMProvider:
        """Get a provider client for the given model.

        Args:
            model_id: Explicit model ID from catalog
            preferred_model: Preferred model name (provider API name)
            info: Direct ModelInfo to use (bypasses resolution)

        Returns:
            Ready-to-use provider client
        """
        if info is None:
            info = await self._catalog.resolve(model_id, preferred_model)

        client = self._clients.get(info.id)
        if client is None:
            builder = PROVIDER_BUILDERS.get(info.provider.lower())
            if builder is None:
                raise ValueError(
                    f"Provider '{info.provider}' is not supported. "
                    f"Supported: {sorted(PROVIDER_BUILDERS)}"
                )

            # Build config from ModelInfo
            from .types import ModelConfig, ModelProvider

            # Convert provider string back to enum
            provider_enum = (
                ModelProvider(info.provider)
                if info.provider in ModelProvider._value2member_map_
                else ModelProvider.OPENAI_COMPATIBLE
            )

            config = ModelConfig(
                provider=provider_enum,
                model=info.name,
                base_url=info.base_url,
                api_key=info.api_key.get_secret_value(),
                timeout_seconds=self._timeout,
                max_retries=self._max_retries,
            )

            client = builder(config)

            if len(self._clients) >= _MAX_CACHED_CLIENTS:
                self._clients.clear()

            self._clients[info.id] = client
            logger.info(
                "LLM client ready: %s/%s (source=%s)",
                info.provider,
                info.name,
                info.source,
            )

        return client

    async def close_all(self) -> None:
        """Close all cached providers."""
        for client in self._clients.values():
            if hasattr(client, "close"):
                await client.close()
        self._clients.clear()

    @property
    def catalog(self) -> ModelCatalog:
        """Access the model catalog."""
        return self._catalog
