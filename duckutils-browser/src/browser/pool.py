"""One shared Chromium, and a limit on how many jobs use it at the same time."""

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator

from playwright.async_api import Browser, BrowserContext, Playwright, async_playwright

from src.core.config import Settings

logger = logging.getLogger(__name__)

_BROWSER_ARGS = [
    # the container is the sandbox: Chromium's own needs privileges a container does not have
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--disable-extensions",
    "--disable-quic",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--proxy-bypass-list=<-loopback>",
    "--mute-audio",
]


class BrowserPool:
    """Every job gets a context of its own, so nothing is kept between jobs."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.slots = asyncio.Semaphore(settings.max_concurrency)
        self.launching = asyncio.Lock()
        self.playwright: Playwright | None = None
        self.browser: Browser | None = None
        # Chromium's own user agent without the "Headless" marker, which some sites answer with HTTP 403
        self.default_user_agent: str | None = None

    async def start(self) -> None:
        self.playwright = await async_playwright().start()
        await self._launch()

    async def stop(self) -> None:
        if self.browser:
            await self.browser.close()
        if self.playwright:
            await self.playwright.stop()

    async def _launch(self) -> None:
        assert self.playwright
        self.browser = await self.playwright.chromium.launch(
            args=_BROWSER_ARGS,
            headless=self.settings.browser_headless,
        )

        probe = await self.browser.new_page()
        try:
            user_agent = await probe.evaluate("navigator.userAgent")
        finally:
            await probe.close()
        self.default_user_agent = user_agent.replace("HeadlessChrome", "Chrome")

    @asynccontextmanager
    async def context(self, **options) -> AsyncIterator[BrowserContext]:
        """A fresh context for one job. The job has `total_timeout_seconds`; raises TimeoutError when it is over."""
        # a crashed Chromium is started again instead of failing every later job
        async with self.launching:
            if not self.browser or not self.browser.is_connected():
                logger.warning("browser_restarted")
                await self._launch()
        assert self.browser

        # waiting for a free slot does not count against the job's time
        async with self.slots:
            context = await self.browser.new_context(
                accept_downloads=False,
                service_workers="block",
                user_agent=self.settings.user_agent or self.default_user_agent,
                **options,
            )
            try:
                async with asyncio.timeout(self.settings.total_timeout_seconds):
                    yield context
            finally:
                await context.close()
