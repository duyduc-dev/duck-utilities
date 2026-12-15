"""The reviewer: checks a finished draft and corrects it with small find/replace edits.

It never fails a reply: whatever goes wrong, the draft stays. The user sees it at work as the tool
'review_answer' in the thinking steps.
"""

import asyncio
import re
from datetime import datetime, timezone

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig

from src.agents.chat.prompts.reviewer import REVIEWER_PROMPT
from src.agents.common.llm import get_llm, message_text
from src.agents.common.progress import get_emit
from src.agents.common.retry import invoke_model
from src.core.config import Settings
from src.core.events import EventType
from src.core.logging import get_logger

logger = get_logger(__name__)

_TOOL_NAME = "review_answer"
# a shorter answer is a greeting or a simple one: not worth a second model call and the wait
_MIN_DRAFT_CHARACTERS = 400
_MAX_DRAFT_CHARACTERS = 60_000
_MAX_QUESTION_CHARACTERS = 12_000
_MAX_EARLIER_TURNS = 2
_MAX_EARLIER_CHARACTERS = 2000
_MAX_TOOL_RESULT_CHARACTERS = 1500

_NOTE = re.compile(r"^\s*NOTE:[ \t]*(.+)$", re.MULTILINE)
_EDIT = re.compile(r"<edit>\s*<old>\n?(.*?)\n?</old>\s*<new>\n?(.*?)\n?</new>\s*</edit>", re.DOTALL)
_VIETNAMESE = re.compile("[ăâđêôơưĂÂĐÊÔƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệịỉọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]")
# shown when the reviewer gave no line of its own
_LINES = {
    "unchanged": ("không cần chỉnh sửa", "no changes needed"),
    "failed": ("không kiểm tra được, giữ nguyên câu trả lời", "could not review, the answer is kept"),
}


def apply_edits(draft: str, edits: list[tuple[str, str]]) -> str:
    """The draft with each edit whose old text occurs exactly once. An edit that would add or remove
    a code fence is left out: it would break a code or widget block."""
    for old, new in edits:
        if old and draft.count(old) == 1 and old.count("```") == new.count("```"):
            draft = draft.replace(old, new)
    return draft


class ChatReviewService:
    def __init__(self, settings: Settings):
        self.settings = settings

    async def review(
        self,
        turns: list[dict],
        draft: str,
        model: str,
        *,
        tool_results: list[tuple[str, str]],
        config: RunnableConfig,
        step_id: str,
        memory_context: str = "",
    ) -> str:
        """The answer as it should stand: `draft`, or its corrected text, also sent as `revised`."""
        if not _MIN_DRAFT_CHARACTERS <= len(draft.strip()) <= _MAX_DRAFT_CHARACTERS:
            return draft

        emit = get_emit(config)
        vietnamese = bool(_VIETNAMESE.search(turns[-1]["content"] + draft[:500]))
        line = lambda key: _LINES[key][0 if vietnamese else 1]
        emit(EventType.TOOL_CALL, step_id=step_id, tool=_TOOL_NAME, args={})

        revised, ok, result = draft, False, line("failed")
        try:
            async with asyncio.timeout(self.settings.chat_review_timeout_seconds):
                reply = await invoke_model(
                    get_llm(self.settings, model=model),
                    [SystemMessage(REVIEWER_PROMPT), HumanMessage(self._request(turns, draft, tool_results, memory_context))],
                )
            text = message_text(reply.content)
            note = _NOTE.search(text)
            if note:
                revised = apply_edits(draft, _EDIT.findall(text))
                ok = True
                result = note.group(1).strip()[:300] if revised != draft else line("unchanged")
        except Exception as exc:  # the draft is already on screen: it stays
            logger.warning("review_failed", error=type(exc).__name__)

        if revised != draft:
            emit(EventType.REVISED, step_id=step_id, text=revised)
        emit(EventType.TOOL_RESULT, step_id=step_id, tool=_TOOL_NAME, ok=ok, result=result)
        return revised

    @staticmethod
    def _request(
        turns: list[dict],
        draft: str,
        tool_results: list[tuple[str, str]],
        memory_context: str = "",
    ) -> str:
        *earlier, last = turns
        parts = [f"Today is {datetime.now(timezone.utc):%A, %d %B %Y} (UTC)."]
        if earlier:
            history = "\n".join(
                f"{turn['role']}: {turn['content'][:_MAX_EARLIER_CHARACTERS]}"
                for turn in earlier[-_MAX_EARLIER_TURNS:]
            )
            parts.append(f"<conversation>\n{history}\n</conversation>")
        files = [a["file_name"] for turn in turns for a in turn.get("attachments") or []]
        if files:
            parts.append(f"Attached by the user, which you cannot see: {', '.join(files)}")
        if memory_context:
            parts.append(
                "The draft was written with the saved preferences and facts below. Following them, "
                "the language included, is never an error: do not undo it.\n" + memory_context
            )
        parts.append(f"<user_message>\n{last['content'][:_MAX_QUESTION_CHARACTERS]}\n</user_message>")
        if tool_results:
            results = "\n".join(
                f"{name}: {result[:_MAX_TOOL_RESULT_CHARACTERS]}" for name, result in tool_results
            )
            parts.append(f"<tool_results>\n{results}\n</tool_results>")
        parts.append(f"<draft>\n{draft}\n</draft>")
        return "\n\n".join(parts)
