"""Model calls that are made again when they fail for a passing reason.

This is the only place that retries the calls of the tool loop and of the subagents (get_llm turns
the client library's own retries off). A call is made at most 1 + len(BACKOFF_SECONDS) times, and a
silent stall is retried only once: it has already cost a whole timeout. So the longest a model call
keeps the user waiting with no answer is two silences of FREE_CLAUDE_CODE_STREAM_CHUNK_TIMEOUT_SECONDS
(300 s) plus the backoffs: about 10 minutes.
"""

import asyncio
from typing import Any, Callable

import anthropic
import httpx
import httpx2
from langchain_core.messages import BaseMessage
from langchain_core.runnables import Runnable

from src.core.logging import get_logger
from src.llm.usage import record_message_usage

logger = get_logger(__name__)

BACKOFF_SECONDS = (1.0, 3.0)  # the wait before each retry

_RETRY_STATUSES = frozenset({408, 429, 500, 502, 503, 504, 529})
# fcc also reports failures as an `error` event inside a stream that started fine (HTTP 200)
_RETRY_ERROR_TYPES = frozenset({"api_error", "overloaded_error", "rate_limit_error", "timeout_error"})


def is_transient(exc: BaseException) -> bool:
    """Whether the same call may well work if made again. Never for a request that is wrong."""
    if isinstance(exc, anthropic.APIStatusError):
        if exc.status_code >= 400:
            return exc.status_code in _RETRY_STATUSES
        body = exc.body if isinstance(exc.body, dict) else {}
        error = body.get("error")
        return isinstance(error, dict) and error.get("type") in _RETRY_ERROR_TYPES
    # TimeoutError includes a stream that goes silent; the transport errors come raw mid-stream
    return isinstance(
        exc,
        (TimeoutError, anthropic.APIConnectionError, httpx.TransportError, httpx2.TransportError),
    )


def is_stall(exc: BaseException) -> bool:
    """Whether the call failed by saying nothing for as long as it may."""
    return isinstance(exc, (TimeoutError, anthropic.APITimeoutError, httpx.TimeoutException, httpx2.TimeoutException))


class _Retries:
    """The retries one model call has left."""

    def __init__(self) -> None:
        self.attempt = 0
        self.stalled = False

    async def again(self, exc: Exception) -> bool:
        """Whether to make the call again after `exc`; waits the backoff first."""
        if self.attempt >= len(BACKOFF_SECONDS) or not is_transient(exc) or (self.stalled and is_stall(exc)):
            return False
        self.stalled = self.stalled or is_stall(exc)
        await _wait(self.attempt, exc)
        self.attempt += 1
        return True


async def _wait(attempt: int, exc: Exception) -> None:
    logger.warning("model_call_retry", attempt=attempt + 1, error=f"{type(exc).__name__}: {str(exc)[:200]}")
    await asyncio.sleep(BACKOFF_SECONDS[attempt])


async def stream_model(
    runnable: Runnable,
    messages: list[BaseMessage],
    send: Callable[[Any], bool],
) -> Any:
    """One streamed call: the joined message, or None when nothing came.

    `send` passes a chunk on and says whether anything of it reached the client. Once something
    did, a failure is raised: a second call would repeat it.
    """
    retries = _Retries()
    while True:
        message, sent = None, False
        try:
            async for chunk in runnable.astream(messages):
                message = chunk if message is None else message + chunk
                sent = send(chunk) or sent
            return message
        except Exception as exc:
            if sent or not await retries.again(exc):
                raise
        finally:  # a call that failed or was cancelled has used its tokens too
            record_message_usage(message)


async def invoke_model(runnable: Runnable, messages: list[BaseMessage]) -> BaseMessage:
    """One call whose answer is not passed on as it arrives, so it can always be made again."""
    retries = _Retries()
    while True:
        try:
            message = await runnable.ainvoke(messages)
            record_message_usage(message)
            return message
        except Exception as exc:
            if not await retries.again(exc):
                raise
