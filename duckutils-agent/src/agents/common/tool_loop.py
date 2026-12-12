"""Shared tool-calling loop: invoke a model, run its tools, and return the final answer."""

import asyncio
import json

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage, HumanMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import BaseTool

from src.agents.common.llm import message_text, thinking_text
from src.agents.common.progress import get_emit
from src.core.events import EventType
from src.core.logging import get_logger

logger = get_logger(__name__)
_RESULT_PREVIEW = 500


async def _call_tool(
    tool: BaseTool | None,
    name: str,
    args: dict,
    timeout: float,
) -> tuple[str, bool]:
    """Errors come back as text, so the model can correct itself."""
    if tool is None:
        return f"Tool '{name}' does not exist.", False
    timeout = (tool.metadata or {}).get("timeout_seconds", timeout)  # a slow tool sets its own
    try:
        result = await asyncio.wait_for(tool.ainvoke(args), timeout=timeout)
        return (
            result
            if isinstance(result, str)
            else json.dumps(result, ensure_ascii=False, default=str)
        ), True
    except Exception as exc:
        error = str(exc) or type(exc).__name__  # a timeout has no message
        logger.warning("tool_failed", tool=name, error=error)
        return f"Error while running tool {name}: {error}", False


async def run_tool_loop(
    llm: BaseChatModel,
    messages: list[BaseMessage],
    tools: list[BaseTool],
    *,
    config: RunnableConfig,
    step_id: str,
    max_iterations: int = 6,
) -> str:
    """Return the model's final answer and emit token/tool_call/tool_result events."""
    emit = get_emit(config)
    timeout = float((config.get("configurable") or {}).get("tool_timeout", 30))
    tool_map = {tool.name: tool for tool in tools}
    runnable = llm.bind_tools(tools) if tools else llm
    messages = list(messages)
    asked_again = False
    for _ in range(max_iterations):
        ai = None
        streamed = ""
        async for chunk in runnable.astream(messages):
            ai = chunk if ai is None else ai + chunk
            reasoning = thinking_text(chunk.content)
            if reasoning:
                emit(EventType.THINKING, step_id=step_id, text=reasoning)
            text = message_text(chunk.content)
            if text:
                streamed += text
                emit(EventType.TOKEN, step_id=step_id, text=text)
        if ai is None:
            return ""
        calls = getattr(ai, "tool_calls", None) or []
        if not calls:
            # what was sent to the client is the answer, even if the joined message lost a piece of it
            answer = message_text(ai.content) or streamed

            # a model sometimes ends with nothing at all: ask once more rather than show a blank reply
            # (never after text was sent: the client would get the answer twice)
            if not answer.strip() and not asked_again:
                asked_again = True
                logger.warning("empty_answer_retry")
                continue
            return answer
        messages.append(ai)
        for call in calls:
            emit(
                EventType.TOOL_CALL,
                step_id=step_id,
                tool=call["name"],
                args=call["args"],
            )
            output, ok = await _call_tool(
                tool_map.get(call["name"]),
                call["name"],
                call["args"],
                timeout,
            )
            emit(
                EventType.TOOL_RESULT,
                step_id=step_id,
                tool=call["name"],
                ok=ok,
                result=output[:_RESULT_PREVIEW],
            )
            messages.append(
                ToolMessage(
                    content=output,
                    tool_call_id=call["id"],
                    name=call["name"],
                )
            )

            # a tool that waits for the user (ask_user) ends the reply: the answer comes next turn
            tool = tool_map.get(call["name"])
            if ok and tool and (tool.metadata or {}).get("ends_turn"):
                return ""
    messages.append(
        HumanMessage(
            "Stop calling tools. Synthesize the final answer from the information collected."
        )
    )
    final = await runnable.ainvoke(messages)  # same tools, or the earlier calls are not accepted
    return message_text(final.content)
