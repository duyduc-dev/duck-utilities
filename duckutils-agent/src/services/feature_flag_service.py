"""Tell whether a feature flag is on. The flags live in the backend database."""

import time
from collections.abc import Callable

from src.clients.backend_client import BackendClient
from src.core.config import Settings
from src.core.feature_flags import FeatureFlag
from src.core.logging import get_logger

logger = get_logger(__name__)

# how long the answer of the backend is kept before the backend is asked again
_CACHE_SECONDS = 5


class FeatureFlagService:
    """Call from outside: is_enabled. Keeps the last answer of the backend in this object."""

    def __init__(
        self,
        settings: Settings,
        backend: BackendClient | None = None,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._backend = backend or BackendClient(settings)
        self._clock = clock

        # the last answer of the backend, and when it came
        self._flags: dict[FeatureFlag, bool] = {}
        self._read_at: float | None = None

    async def is_enabled(self, flag: FeatureFlag) -> bool:
        """Whether the flag is on. Off when the backend has never answered."""
        now = self._clock()
        is_fresh = self._read_at is not None and now - self._read_at < _CACHE_SECONDS
        if is_fresh:
            return self._flags.get(flag, False)

        try:
            answer = await self._backend.get_feature_flags()

            # a key this agent does not know is left out
            self._flags = {
                FeatureFlag(key): enabled for key, enabled in answer.items() if key in FeatureFlag
            }
        except Exception as error:
            # the last answer stays; a down backend is not asked again for a few seconds either
            logger.warning("feature_flags_not_read", error=str(error)[:200])

        self._read_at = now
        return self._flags.get(flag, False)
