"""The calls of one run that wait for the CLI's result. Lives in memory, in this process only."""

import asyncio
import uuid
from typing import Callable

from src.core.events import EventType
from src.core.exceptions import ToolFailedError

# the longest result of one call the CLI may send
MAX_RESULT_CHARACTERS = 100_000


class ClientToolBroker:
    """One per run. `call` is used by the tools, `resolve` by the tool-results endpoint.

    A call takes one result only. Errors raised here may hold the CLI's text (file contents,
    command output), so they are ToolFailedError, which the tool loop does not log.
    """

    def __init__(self, user_id: str, tool_names: list[str], timeout_seconds: float):
        self.user_id = user_id
        self.tool_names = tool_names
        self.timeout_seconds = timeout_seconds
        self.calls_made = 0  # once above 0, the reply must not be run again from the start
        self._pending: dict[str, asyncio.Future] = {}
        self._answered: set[str] = set()

    async def call(self, tool: str, args: dict, emit: Callable[..., None]) -> str:
        """Ask the CLI to do `tool`, and wait for what it says."""
        call_id = uuid.uuid4().hex
        future = asyncio.get_running_loop().create_future()
        self._pending[call_id] = future  # before the event: the result must find it
        self.calls_made += 1
        try:
            emit(
                EventType.CLIENT_TOOL_CALL,
                call_id=call_id,
                tool=tool,
                args=args,
                timeout_seconds=int(self.timeout_seconds),
            )
            status, content = await asyncio.wait_for(future, self.timeout_seconds)
        except TimeoutError:
            raise ToolFailedError(
                f"No result from the user's machine within {int(self.timeout_seconds)} seconds. "
                "The action may or may not have happened: check before you do it again."
            ) from None
        finally:
            self._pending.pop(call_id, None)

        if status == "denied":
            raise ToolFailedError(
                f"The user denied this action. Do not try it again. {content}".strip()
            )
        if status != "ok":
            raise ToolFailedError(f"The tool failed on the user's machine: {content}")
        return content or "(no output)"

    def resolve(self, call_id: str, status: str, content: str) -> str:
        """Give a waiting call its result: "accepted", "answered" (had one) or "unknown"."""
        if call_id in self._answered:
            return "answered"
        future = self._pending.get(call_id)
        if future is None or future.done():  # done: timed out or cancelled, not yet removed
            return "unknown"
        self._answered.add(call_id)
        future.set_result((status, content))
        return "accepted"
