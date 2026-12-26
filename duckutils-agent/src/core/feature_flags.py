from enum import StrEnum


class FeatureFlag(StrEnum):
    """The feature flags the backend keeps in its database; the value is the key there."""

    CLAUDE_AGENT = "claude_agent"
    BROWSER_TOOLS = "browser_tools"
    PROMPT_CACHE = "prompt_cache"

    @property
    def is_on_by_default(self) -> bool:
        """What the flag is when the backend does not list it or cannot be reached."""
        return self is FeatureFlag.PROMPT_CACHE
