"""Tell whether a feature flag is on for a user. The flags live in the backend database."""

import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass

from src.clients.backend_client import BackendClient
from src.core.config import Settings
from src.core.feature_flags import FeatureFlag
from src.core.logging import get_logger

logger = get_logger(__name__)

# how long the answer of the backend is kept before the backend is asked again
_CACHE_SECONDS = 5
_LEGACY_CLAUDE_AGENT_KEY = "herdr_chat"
# how many users have their answer kept: the least recently asked is dropped first
_MAX_USERS = 500


@dataclass
class _Answer:
    flags: dict[FeatureFlag, bool]
    read_at: float


class FeatureFlagService:
    """Call from outside: is_enabled. Keeps the last answer of the backend for each user."""

    def __init__(
        self,
        settings: Settings,
        backend: BackendClient | None = None,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._backend = backend or BackendClient(settings)
        self._clock = clock

        # user id (None: no user) -> the last answer of the backend for that user
        self._answers: OrderedDict[str | None, _Answer] = OrderedDict()

    async def is_enabled(self, flag: FeatureFlag, user_id: str | None = None) -> bool:
        """Whether the flag is on for this user. Off when the backend has never answered for them.

        Without a user id the answer is the one for a user who is in no list.
        """
        now = self._clock()
        answer = self._answers.get(user_id)
        if answer is not None:
            self._answers.move_to_end(user_id)

        is_fresh = answer is not None and now - answer.read_at < _CACHE_SECONDS
        if is_fresh:
            return answer.flags.get(flag, flag.is_on_by_default)

        # the last answer stays when the backend is down; it is not asked again for a few seconds
        flags = answer.flags if answer is not None else {}
        try:
            read = await self._backend.get_feature_flags(user_id)

            # a key this agent does not know is left out
            flags = {
                FeatureFlag(key): enabled for key, enabled in read.items() if key in FeatureFlag
            }

            # the flag herdr_chat is now claude_agent: until the backend lists the new key, the old
            # one decides (remove this when the backend sends claude_agent)
            if FeatureFlag.CLAUDE_AGENT not in flags and _LEGACY_CLAUDE_AGENT_KEY in read:
                flags[FeatureFlag.CLAUDE_AGENT] = read[_LEGACY_CLAUDE_AGENT_KEY]
        except Exception as error:
            logger.warning("feature_flags_not_read", error=str(error)[:200])

        self._answers[user_id] = _Answer(flags=flags, read_at=now)
        self._answers.move_to_end(user_id)
        while len(self._answers) > _MAX_USERS:
            self._answers.popitem(last=False)

        return flags.get(flag, flag.is_on_by_default)
