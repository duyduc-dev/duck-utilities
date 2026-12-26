"""What a message to a Claude agent says (ClaudeHeadlessChatService): the prompt, a short recap in a
new session, and the `TITLE:` last line of its first answer.
"""

import re

# a new session does not know the earlier turns: this many are given to it as a short recap
RECAP_TURNS = 6
RECAP_TURN_MAX_CHARACTERS = 600
# the last line of the first answer names the conversation ("TITLE: ..."); the longest name kept
TITLE_LINE = re.compile(r"^\s*TITLE:\s*(.*?)\s*$", re.IGNORECASE)
TITLE_MAX_CHARACTERS = 60
# Markdown marks and quotes that do not belong in a title
_TITLE_MARKS = re.compile(r"[*`#]")
_TITLE_QUOTES = "\"'“”‘’ "
PROMPT_TEMPLATE = (
    # the prompt starts with our own words: a message that begins with "/" or "!" must not be taken
    # for a command of Claude Code, which could change the settings of the developer
    "You are answering a message from a user of the DuckAI chat (see CLAUDE.md). Work only "
    "inside {work_dir}: do not read, change or run anything outside it, and never change any "
    "settings.\n\n"
    "{recap}"
    "The message of the user:\n{text}\n\n"
    "{attachments}"
    "---\n"
    "Your final message is the answer the user reads.{title}"
)
# the message of the first turn repeats it: a model follows the message more surely than the file
TITLE_REMINDER = (
    " This is the first message of the conversation: end your final message with a last line "
    "`TITLE: <title>` of at most 6 words, written in the language the text of the user's message "
    "is written in (an English message gets an English title), whatever language you answer in "
    "(see CLAUDE.md)."
)


def build_recap(history: list[dict] | None) -> str:
    """The last turns of the conversation as a recap for a new session ("" when there are none)."""
    earlier_turns = (history or [])[-RECAP_TURNS:]
    if not earlier_turns:
        return ""

    lines = [
        f"{'User' if turn['role'] == 'user' else 'Assistant'}: "
        f"{str(turn['content'])[:RECAP_TURN_MAX_CHARACTERS]}"
        for turn in earlier_turns
    ]
    if any(turn.get("attachments") for turn in history):
        lines.append("(Earlier messages had attachments that you cannot see.)")

    return (
        "The conversation so far, for context only (do not answer it again):\n"
        + "\n".join(lines)
        + "\n\n"
    )


def split_title(reply: str) -> tuple[str, str]:
    """(the reply without its `TITLE:` last line, the title). The title is "" without such a line."""
    reply_lines = reply.rstrip().splitlines()
    title_match = TITLE_LINE.match(reply_lines[-1]) if reply_lines else None
    if not title_match:
        return reply, ""

    title = _TITLE_MARKS.sub("", title_match.group(1)).strip(_TITLE_QUOTES)
    title = title.rstrip(".")[:TITLE_MAX_CHARACTERS].strip(_TITLE_QUOTES)

    return "\n".join(reply_lines[:-1]).rstrip(), title
