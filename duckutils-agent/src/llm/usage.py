"""The tokens a chat run has used, added up over every model call made for it.

The meter of a run lives in a context variable, so it reaches whatever the run does without being
passed along: the tool loop, the subagents and the reviewer, and the tasks they start. Outside
`metered` nothing is counted.
"""

from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Callable, Iterator


class UsageMeter:
    """The running total; `report` is given it each time a call adds to it."""

    def __init__(self, report: Callable[[dict[str, int]], None]):
        self._report = report
        self.input_tokens = 0
        self.output_tokens = 0

    def add(self, input_tokens: int, output_tokens: int) -> None:
        if not (input_tokens or output_tokens):
            return
        self.input_tokens += input_tokens
        self.output_tokens += output_tokens
        self._report(
            {
                "input_tokens": self.input_tokens,
                "output_tokens": self.output_tokens,
                "total_tokens": self.input_tokens + self.output_tokens,
            }
        )


_meter: ContextVar[UsageMeter | None] = ContextVar("usage_meter", default=None)


@contextmanager
def metered(report: Callable[[dict[str, int]], None]) -> Iterator[None]:
    token = _meter.set(UsageMeter(report))
    try:
        yield
    finally:
        _meter.reset(token)


def record_usage(input_tokens: int, output_tokens: int) -> None:
    """Add one model call to the run's total."""
    meter = _meter.get()
    if meter:
        meter.add(input_tokens, output_tokens)


def record_message_usage(message: Any) -> None:
    """The same, from the `usage_metadata` of a LangChain message (nothing when it has none)."""
    usage = getattr(message, "usage_metadata", None)
    if usage:
        record_usage(usage.get("input_tokens", 0), usage.get("output_tokens", 0))
