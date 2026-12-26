"""Why a Claude agent could not answer: the caller then answers with the normal model."""

# what Claude Code says when it has no login, or the login has expired
LOGIN_PHRASES = ("Not logged in", "Please run /login")
LOGIN_REASON = "the Claude agent needs a login"
UNSAFE_REASON = "the Claude agents are not set up safely"


class ClaudeFallback(Exception):
    """The Claude agent could not take this message: the caller answers it with the normal model.

    `reason` is short and safe to show to the user; `detail` is for the log only.
    """

    def __init__(self, reason: str, detail: str = ""):
        super().__init__(detail or reason)
        self.reason = reason
