"""What the client has been sent of a reply, kept so the reviewer can check it."""

from typing import Callable

from src.core.events import EventType


class ReplyDraft:
    """An `emit` that passes every event on and notes what the reviewer needs."""

    def __init__(self, emit: Callable[..., None]):
        self._emit = emit
        self._pieces: list[str] = []
        self.tool_results: list[tuple[str, str]] = []
        self.asked = False  # the reply ends with a question to the user

    @property
    def text(self) -> str:
        return "".join(self._pieces)

    def emit(self, type_: str, **fields) -> None:
        if type_ == EventType.TOKEN:
            self._pieces.append(fields["text"])
        elif type_ == EventType.TOOL_RESULT:
            self.tool_results.append((fields["tool"], fields["result"]))
        elif type_ == EventType.QUESTION:
            self.asked = True
        self._emit(type_, **fields)
