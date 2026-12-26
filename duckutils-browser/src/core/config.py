"""Settings of the browser service, read from the environment."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )

    # The agent sends this key. Empty = no key is checked (local development only).
    browser_api_key: str = ""

    # Set BROWSER_HEADLESS=false to watch Chromium locally; keep headless on servers.
    browser_headless: bool = True

    # Pages rendered at the same time; each one takes a few hundred MB
    max_concurrency: int = Field(
        default=3,
        ge=1,
    )

    # Longest wait for a page to start loading, and for the whole job
    navigation_timeout_seconds: int = Field(
        default=20,
        ge=1,
    )
    total_timeout_seconds: int = Field(
        default=40,
        ge=1,
    )

    # Longest time to draw one picture from code (POST /api/v1/image)
    image_timeout_seconds: int = Field(
        default=10,
        ge=1,
    )

    # Longest time for a WebGL picture (the realistic render needs more than svg or html: on one CPU the shaders
    # alone compile for several seconds)
    webgl_timeout_seconds: int = Field(
        default=20,
        ge=1,
    )

    # How long to wait for the page's own requests to settle after it has loaded
    settle_seconds: float = Field(
        default=4.0,
        ge=0,
    )

    # Scrolls down the page to load what appears only when it is seen
    max_scrolls: int = Field(
        default=8,
        ge=0,
    )

    # A page that asks for more than this many requests is cut off
    max_requests: int = Field(
        default=300,
        ge=1,
    )

    # Longest text a caller may ask for
    max_characters: int = Field(
        default=40000,
        ge=1000,
    )

    # Only for tests and local work: lets the browser reach private addresses
    allow_private_networks: bool = False

    # By default Chromium supplies its own user agent. Set USER_AGENT to override it.
    user_agent: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
