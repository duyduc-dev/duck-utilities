from langchain_core.runnables import RunnableConfig

from src.agents.chat.state import ChatState
from src.agents.chat.steps import Node
from src.agents.common.progress import get_emit, tracked_node
from src.core.events import EventType
from src.services.chat.code_reply_service import CodeReplyService


def reply(replies: CodeReplyService):
    @tracked_node(Node.REPLY.step)
    async def node(state: ChatState, config: RunnableConfig) -> dict:
        emit = get_emit(config)
        reply_characters = 0
        finish_reason = "stop"

        # CLI coding mode: the run has a broker for the tools of the user's machine
        broker = (config.get("configurable") or {}).get("client_tools")
        if broker:
            answer = await replies.answer_with_client_tools(
                state["messages"],
                state.get("model_id"),
                broker=broker,
                config=config,
                step_id=Node.REPLY.step.id,
            )
            return {
                "finish_reason": finish_reason,
                "reply_characters": len(answer),
            }

        # a fixed answer to one question, so the model is not called
        answer = await replies.answer_easter_egg(
            state["messages"],
            config=config,
            step_id=Node.REPLY.step.id,
        )

        # with tools the loop sends the text and the tool events itself
        if answer is None:
            answer = await replies.answer_with_tools(
                state["messages"],
                state.get("model_id"),
                config=config,
                step_id=Node.REPLY.step.id,
                run_id=state.get("run_id"),
                artifacts=state.get("artifacts"),
            )
        if answer is not None:
            return {
                "finish_reason": finish_reason,
                "reply_characters": len(answer),
            }

        async for item in replies.stream(state["messages"], state.get("model_id")):
            if "text" in item:
                reply_characters += len(item["text"])
                emit(EventType.TOKEN, step_id=Node.REPLY.step.id, text=item["text"])
            else:
                finish_reason = item["finish_reason"]

        return {
            "finish_reason": finish_reason,
            "reply_characters": reply_characters,
        }

    return node
