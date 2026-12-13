"""What the subagents share: one more try, and a failure the leader can work around."""

import asyncio
from typing import Awaitable, Callable

from langchain_core.tools import BaseTool

from src.agents.common.retry import is_transient
from src.core.exceptions import ToolFailedError
from src.core.logging import get_logger

logger = get_logger(__name__)

_FAILED = "This specialist failed, so nothing came back from it. Do this part yourself."


class SubagentTool(BaseTool):
    metadata: dict = {"timeout_seconds": 300, "parallel": True}
    # ends before the tool loop's timeout, so the leader still gets the message below
    deadline_seconds: float = 290

    async def _attempt(
        self,
        work: Callable[[], Awaitable[str]],
        may_retry: Callable[[], bool] = lambda: True,
    ) -> str:
        """`work`, once more after a passing failure if `may_retry` says that repeats nothing."""
        try:
            async with asyncio.timeout(self.deadline_seconds):
                try:
                    return await work()
                except Exception as exc:
                    if not (is_transient(exc) and may_retry()):
                        raise
                    logger.warning("subagent_retry", tool=self.name, error=type(exc).__name__)
                    return await work()
        except Exception as exc:
            logger.warning("subagent_failed", tool=self.name, error=type(exc).__name__)
            raise ToolFailedError(_FAILED) from exc
