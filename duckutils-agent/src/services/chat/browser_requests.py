"""The requests of one chat run to the user's own browser, which wait for the frontend's answer.

The agent sends a `browser_request` event; the frontend hands it to the Duck Chrome extension and
posts the result back. Lives in memory, in this process only. A request has one answer: it is
removed when answered, timed out, or when its run ends.
"""

import asyncio
import uuid
from collections.abc import Callable
from typing import Any

from src.core.events import EventType


class BrowserError(Exception):
    """The browser could not do it. The message is for the model, and holds no page content."""


class BrowserStopped(BrowserError):
    """The extension says the user stopped the run's work in the browser. The message is the whole tool result."""


# the error codes the extension sends in `error`, and what the model is told
USER_TOOK_OVER = "user_took_over"
PAUSED_TIMEOUT = "paused_timeout"
TOOK_OVER_MESSAGE = (
    "The user took over this tab. Stop using browser tools for this request: do not call any browser_* tool again. "
    "Say in one sentence what you did so far, and ask the user what they want next."
)
PAUSED_MESSAGE = (
    "The user paused for too long, so this browser action was not done. "
    "Ask the user if you should continue."
)


class BrowserRequests:
    """One for the whole service. `request` is used by the tools, `resolve` by the result endpoint."""

    def __init__(self) -> None:
        # (run_id, request id) -> (user the run belongs to, the waiting answer)
        self._pending: dict[tuple[str, str], tuple[str, asyncio.Future]] = {}

    async def request(
        self,
        run_id: str,
        user_id: str,
        emit: Callable[..., None],
        action: str,
        timeout_seconds: float,
        **fields: Any,
    ) -> dict:
        """Ask the browser to do `action` and wait for the result.

        Raises BrowserError on a timeout, or when the browser answers `ok: false`.
        """
        request_id = str(uuid.uuid4())
        future = asyncio.get_running_loop().create_future()
        key = (run_id, request_id)
        self._pending[key] = (user_id, future)  # before the event: the result must find it
        try:
            emit(
                EventType.BROWSER_REQUEST,
                id=request_id,
                run_id=run_id,
                action=action,
                **{name: value for name, value in fields.items() if value is not None},
            )
            result = await asyncio.wait_for(future, timeout_seconds)
        except TimeoutError:
            raise BrowserError(
                f"the browser did not answer within {int(timeout_seconds)} seconds. "
                "The extension may not be connected, or the user did not approve the action."
            ) from None
        finally:
            self._pending.pop(key, None)

        if not result.get("ok"):
            reason = str(result.get("error") or result.get("reason") or "the browser could not do that")
            if reason.strip() == USER_TOOK_OVER:
                raise BrowserStopped(TOOK_OVER_MESSAGE)
            if reason.strip() == PAUSED_TIMEOUT:
                raise BrowserStopped(PAUSED_MESSAGE)
            raise BrowserError(reason)
        return result

    def resolve(self, run_id: str, user_id: str, request_id: str, result: dict) -> bool:
        """Give a waiting request its result. False when no request of this user's run has that id."""
        entry = self._pending.get((run_id, request_id))
        if entry is None or entry[0] != user_id or entry[1].done():
            return False
        entry[1].set_result(result)
        return True

    def clear_run(self, run_id: str) -> None:
        """The run is over: whatever still waits is told so."""
        for key in [key for key in self._pending if key[0] == run_id]:
            _, future = self._pending.pop(key)
            if not future.done():
                future.set_result(
                    {
                        "ok": False,
                        "error": "the run has ended",
                    }
                )


class BrowserSession:
    """What the browser tools of one run share: the registry, the run, its user and its event sink."""

    def __init__(
        self,
        requests: BrowserRequests,
        run_id: str,
        user_id: str,
        emit: Callable[..., None],
        conversation_id: str | None = None,
    ):
        self.requests = requests
        self.run_id = run_id
        self.user_id = user_id
        self.emit = emit
        self.conversation_id = conversation_id

        # the user took over the tab: no browser call is made again in this run
        self.took_over = False

        # the tabs this run has already worked on (None: the current tab): the user is brought to
        # a tab once per run, not on every click
        self.fronted_tabs: set[int | None] = set()

        # the last page-reading call and how many times in a row it gave the same page (loop guard)
        self.last_page_call: tuple | None = None
        self.same_page_count = 0

    async def call(self, action: str, timeout_seconds: float, **fields: Any) -> dict:
        # after a take-over the extension is not contacted again
        if self.took_over:
            raise BrowserStopped(TOOK_OVER_MESSAGE)

        try:
            return await self.requests.request(
                self.run_id, self.user_id, self.emit, action, timeout_seconds, **fields
            )
        except BrowserStopped as stopped:
            if str(stopped) == TOOK_OVER_MESSAGE:
                self.took_over = True
            raise
