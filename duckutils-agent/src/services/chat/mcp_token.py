"""The token a Claude agent sends to the MCP server of the chat: `<conversation id>.<signature>`.

The signature is an HMAC of the conversation id with a server secret. It does not change for the
life of the conversation, because Claude Code reads its MCP settings once, when it starts.
"""

import hashlib
import hmac


def make_token(secret: str, conversation_id: str) -> str:
    signature = hmac.new(secret.encode(), conversation_id.encode(), hashlib.sha256).hexdigest()

    return f"{conversation_id}.{signature}"


def conversation_of(secret: str, token: str) -> str | None:
    """The conversation id the token was made for, or None when the token is not valid."""
    conversation_id, _, _ = token.rpartition(".")
    if not secret or not conversation_id:
        return None

    is_valid = hmac.compare_digest(token.encode(), make_token(secret, conversation_id).encode())

    return conversation_id if is_valid else None
