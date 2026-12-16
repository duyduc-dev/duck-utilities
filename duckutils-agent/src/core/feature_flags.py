from enum import StrEnum


class FeatureFlag(StrEnum):
    """The feature flags the backend keeps in its database; the value is the key there."""

    HERDR_CHAT = "herdr_chat"
    BROWSER_TOOLS = "browser_tools"
