"""What the admin page of free-claude-code has set, as far as the model list needs it."""

from __future__ import annotations

import logging

import httpx

logger = logging.getLogger(__name__)

# the only settings looked at; the rest of the admin config is never kept or logged
_MODEL_KEYS = frozenset({"MODEL_SONNET", "MODEL_FABLE", "MODEL_OPUS", "MODEL_HAIKU"})
_TIMEOUT_SECONDS = 3.0


class FccAdminClient:
    def __init__(self, base_url: str, *, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.url = f"{base_url.rstrip('/')}/admin/api/config"
        self._transport = transport

    async def set_model_keys(self) -> set[str]:
        """The model overrides that have a value. Empty when the config cannot be read."""
        try:
            async with httpx.AsyncClient(timeout=_TIMEOUT_SECONDS, transport=self._transport) as client:
                response = await client.get(self.url)
                response.raise_for_status()
            return {
                item["key"]
                for item in response.json()["fields"]
                if item.get("key") in _MODEL_KEYS and str(item.get("value") or "").strip()
            }
        except Exception as exc:  # chat must go on without it
            # the type only: the message could quote the config
            logger.warning("Cannot read the free-claude-code config: %s", type(exc).__name__)
            return set()
