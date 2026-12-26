"""Shared tool-calling loop: invoke a model, run its tools, and return the final answer."""

import asyncio
import base64
import json
import time

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage, HumanMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import BaseTool

from src.agents.common.llm import message_text, thinking_text
from src.agents.common.page_snapshots import prune_page_snapshots
from src.agents.common.progress import get_emit
from src.agents.common.retry import invoke_model, stream_model
from src.core.events import EventType
from src.core.exceptions import ToolFailedError
from src.core.logging import get_logger
from src.services.image_downscale import shrink_image

logger = get_logger(__name__)
_RESULT_PREVIEW = 500


async def call_tool(
    tool: BaseTool | None,
    name: str,
    args: dict,
    timeout: float,
) -> tuple[str, bool, list[dict]]:
    """Errors come back as text, so the model can correct itself.

    A tool that wants the model to look at pictures returns a dict with `model_images`, a list of
    {"media_type", "data" (base64)}. They are not part of the text result: the loop shows them to the model.
    """
    if tool is None:
        return f"Tool '{name}' does not exist.", False, []
    timeout = (tool.metadata or {}).get("timeout_seconds", timeout)  # a slow tool sets its own
    try:
        result = await asyncio.wait_for(tool.ainvoke(args), timeout=timeout)
        images: list[dict] = []
        if isinstance(result, dict) and "model_images" in result:
            result = dict(result)
            images = result.pop("model_images")
        return (
            (
                result
                if isinstance(result, str)
                else json.dumps(result, ensure_ascii=False, default=str)
            ),
            True,
            images,
        )
    except ToolFailedError as exc:  # may hold the user's text: given to the model, not logged
        return str(exc), False, []
    except Exception as exc:
        error = str(exc) or type(exc).__name__  # a timeout has no message
        # a private tool's error can quote its arguments: only its kind is logged
        logger.warning(
            "tool_failed", tool=name, error=type(exc).__name__ if is_private(tool) else error
        )
        return f"Error while running tool {name}: {error}", False, []


def is_private(tool: BaseTool | None) -> bool:
    """A tool whose arguments and result are the user's own: no tool events, and nothing logged."""
    return bool(tool and (tool.metadata or {}).get("private"))


def _after_answer(tool: BaseTool | None) -> bool:
    """A tool called once the answer is written, such as saving a memory."""
    return bool(tool and (tool.metadata or {}).get("after_answer"))


def _batches(calls: list[dict], tool_map: dict[str, BaseTool]) -> list[list[dict]]:
    """The calls of one round in the order to run them. Those of tools marked `parallel` form one
    batch, run at the same time where the first of them stands; every other call is its own batch."""
    batches: list[list[dict]] = []
    parallel: list[dict] = []
    for call in calls:
        tool = tool_map.get(call["name"])
        if not (tool and (tool.metadata or {}).get("parallel")):
            batches.append([call])
            continue
        if not parallel:
            batches.append(parallel)
        parallel.append(call)
    return batches


async def run_tool_loop(
    llm: BaseChatModel,
    messages: list[BaseMessage],
    tools: list[BaseTool],
    *,
    config: RunnableConfig,
    step_id: str,
    max_iterations: int = 6,
    sees_images: bool = False,
) -> str:
    """`_run_tool_loop`, and when the run called a browser tool, one line that sums it up.

    The line `browser_run_summary` is for comparing the cost of browser runs.
    """
    stats = {"rounds": 0, "input_tokens": 0, "output_tokens": 0, "browser_calls": 0}
    started = time.monotonic()
    try:
        return await _run_tool_loop(
            llm,
            messages,
            tools,
            config=config,
            step_id=step_id,
            max_iterations=max_iterations,
            sees_images=sees_images,
            stats=stats,
        )
    finally:
        if stats["browser_calls"]:
            logger.info(
                "browser_run_summary",
                step_id=step_id,
                rounds=stats["rounds"],
                input_tokens=stats["input_tokens"],
                output_tokens=stats["output_tokens"],
                elapsed_seconds=round(time.monotonic() - started, 1),
            )


async def _run_tool_loop(
    llm: BaseChatModel,
    messages: list[BaseMessage],
    tools: list[BaseTool],
    *,
    config: RunnableConfig,
    step_id: str,
    max_iterations: int = 6,
    sees_images: bool = False,
    stats: dict,
) -> str:
    """Return the model's final answer and emit token/tool_call/tool_result events.

    A picture a tool makes for the model (`model_images`) is shown to it only when `sees_images`: a
    model not known to read images is told it cannot look at pictures.
    """
    emit = get_emit(config)
    timeout = float((config.get("configurable") or {}).get("tool_timeout", 30))
    tool_map = {tool.name: tool for tool in tools}
    runnable = llm.bind_tools(tools) if tools else llm
    messages = list(messages)
    asked_again = False
    answered = False  # the text is written, and only `after_answer` tools were called with it
    # without it (a subagent) nothing reaches the client, so a failed call can always be made again
    has_client = bool((config.get("configurable") or {}).get("emit"))
    streamed = ""

    def send(chunk) -> bool:
        nonlocal streamed
        if not has_client:
            return False
        reasoning = thinking_text(chunk.content)
        if reasoning:
            emit(EventType.THINKING, step_id=step_id, text=reasoning)
        text = message_text(chunk.content)
        if text:
            streamed += text
            emit(EventType.TOKEN, step_id=step_id, text=text)
        return bool(reasoning or text)

    picture_message: HumanMessage | None = (
        None  # the newest picture a tool made, still in `messages`
    )

    for round_number in range(1, max_iterations + 1):
        streamed = ""

        # a page the model has seen again in a newer result is not sent a second time
        prune_page_snapshots(messages)

        ai = await stream_model(runnable, messages, send)
        if ai is None:
            return ""

        # what a call costs: its size and what the provider says it used (debug only)
        image_blocks = [
            block
            for message in messages
            if isinstance(message.content, list)
            for block in message.content
            if isinstance(block, dict) and block.get("type") == "image"
        ]
        usage = getattr(ai, "usage_metadata", None) or {}
        stats["rounds"] += 1
        stats["input_tokens"] += usage.get("input_tokens") or 0
        stats["output_tokens"] += usage.get("output_tokens") or 0

        # what the prompt cache did: written to it, and read from it (input_tokens counts both).
        # The raw usage of the response is the fallback when the langchain version leaves them out
        cache_details = usage.get("input_token_details") or {}
        raw_usage = (getattr(ai, "response_metadata", None) or {}).get("usage") or {}
        cache_creation = cache_details.get("cache_creation")
        if cache_creation is None:
            cache_creation = raw_usage.get("cache_creation_input_tokens")
        cache_read = cache_details.get("cache_read")
        if cache_read is None:
            cache_read = raw_usage.get("cache_read_input_tokens")

        logger.debug(
            "model_call",
            step_id=step_id,
            round=round_number,
            messages=len(messages),
            image_count=len(image_blocks),
            image_bytes=sum(len(block["source"]["data"]) * 3 // 4 for block in image_blocks),
            input_tokens=usage.get("input_tokens"),
            output_tokens=usage.get("output_tokens"),
            cache_creation_input_tokens=cache_creation,
            cache_read_input_tokens=cache_read,
        )
        calls = getattr(ai, "tool_calls", None) or []
        if not calls:
            # what was sent to the client is the answer, even if the joined message lost a piece of it
            answer = message_text(ai.content) or streamed

            # a model sometimes ends with nothing at all: ask once more rather than show a blank reply
            # (never after text was sent: the client would get the answer twice)
            if not answer.strip() and not asked_again and not answered:
                asked_again = True
                logger.warning("empty_answer_retry")
                continue
            return answer
        stats["browser_calls"] += sum(call["name"].startswith("browser_") for call in calls)
        messages.append(ai)
        answered = bool((message_text(ai.content) or streamed).strip()) and all(
            _after_answer(tool_map.get(call["name"])) for call in calls
        )
        seen_images: list[dict] = []
        for batch in _batches(calls, tool_map):
            for call in batch:
                if is_private(tool_map.get(call["name"])):
                    continue
                emit(
                    EventType.TOOL_CALL,
                    step_id=step_id,
                    tool=call["name"],
                    args=call["args"],
                )
            results = await asyncio.gather(
                *(
                    call_tool(tool_map.get(call["name"]), call["name"], call["args"], timeout)
                    for call in batch
                )
            )
            # in the order of the calls, so a client can match each result to its call
            for call, (output, ok, images) in zip(batch, results):
                if images and not sees_images:
                    # a text-only model cannot use the picture: it is not shown to it
                    output += (
                        "\n\nYou cannot look at pictures, so the picture was not shown to you."
                    )
                    images = []

                if not is_private(tool_map.get(call["name"])):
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
                seen_images.extend(images)

                # a tool that waits for the user (ask_user) ends the reply: the answer comes next turn
                tool = tool_map.get(call["name"])
                if ok and tool and (tool.metadata or {}).get("ends_turn"):
                    return ""

        # the pictures come after every tool result of the round: a tool call must be answered
        # by its result right away, before anything else
        if seen_images:
            # smaller copies, as for the pictures the user attaches; one that is not an image is left out
            small_images = []
            for image in seen_images:
                try:
                    data, media_type = await asyncio.to_thread(
                        shrink_image,
                        base64.b64decode(image["data"]),
                        image["media_type"],
                    )
                except ValueError:
                    continue
                small_images.append(
                    {
                        "media_type": media_type,
                        "data": base64.b64encode(data).decode("ascii"),
                    }
                )
            seen_images = small_images

        if seen_images:
            # only the newest picture stays in the conversation: an older one is a note, so the
            # same picture is not paid for again in every round that follows
            if picture_message is not None:
                picture_message.content = "[A picture a tool showed you earlier was removed. Call the tool again to see it again.]"
            picture_message = HumanMessage(
                content=[
                    {
                        "type": "text",
                        "text": "The picture the tool made for you to look at (the user does not see it):",
                    },
                    *(
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": image["media_type"],
                                "data": image["data"],
                            },
                        }
                        for image in seen_images
                    ),
                ]
            )
            messages.append(picture_message)
    messages.append(
        HumanMessage(
            "Stop calling tools. Synthesize the final answer from the information collected."
        )
    )
    final = await invoke_model(
        runnable, messages
    )  # same tools, or the earlier calls are not accepted
    answer = message_text(final.content)
    if has_client and answer:  # not streamed above, so the client has not seen it
        emit(EventType.TOKEN, step_id=step_id, text=answer)
    return answer
