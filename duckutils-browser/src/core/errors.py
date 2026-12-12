"""Errors the service reports to its caller."""


class RenderError(Exception):
    """A job that could not be done. The message is for the caller, so it says why."""

    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status
