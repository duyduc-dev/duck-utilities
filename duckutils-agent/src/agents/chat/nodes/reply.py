from langchain_core.runnables import RunnableConfig

from src.agents.chat.state import ChatState
from src.agents.chat.steps import Node
from src.agents.common.progress import get_emit, tracked_node
from src.core.events import EventType
from src.services.chat.code_reply_service import CodeReplyService
from src.services.chat.reply_draft import ReplyDraft


def reply(replies: CodeReplyService):
    @tracked_node(Node.REPLY.step)
    async def node(state: ChatState, config: RunnableConfig) -> dict:
        emit = get_emit(config)
        cfg = config.get("configurable") or {}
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
                memory=state.get("memory"),
                run_id=state.get("run_id"),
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

        if answer is not None:
            return {
                "finish_reason": finish_reason,
                "reply_characters": len(answer),
            }

        # everything from here goes through the draft, which the reviewer checks at the end
        draft = ReplyDraft(emit)
        drafting = {**config, "configurable": {**(config.get("configurable") or {}), "emit": draft.emit}}

        # with tools the loop sends the text and the tool events itself
        answer = await replies.answer_with_tools(
            state["messages"],
            state.get("model_id"),
            config=drafting,
            step_id=Node.REPLY.step.id,
            run_id=state.get("run_id"),
            artifacts=state.get("artifacts"),
            memory=state.get("memory"),
            browser=cfg.get("browser") if state.get("browser_connected") else None,
            user_id=state.get("user_id"),
            conversation_id=state.get("conversation_id"),
        )
        if answer is None:
            async for item in replies.stream(
                state["messages"], state.get("model_id"), memory=state.get("memory")
            ):
                if "text" in item:
                    draft.emit(EventType.TOKEN, step_id=Node.REPLY.step.id, text=item["text"])
                else:
                    finish_reason = item["finish_reason"]

        final = await replies.review(
            state["messages"],
            draft,
            state.get("model_id"),
            config=config,
            step_id=Node.REPLY.step.id,
            memory=state.get("memory"),
        )
        return {
            "finish_reason": finish_reason,
            "reply_characters": len(final),
        }

    return node
