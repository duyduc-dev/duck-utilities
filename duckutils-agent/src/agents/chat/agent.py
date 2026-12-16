"""Chat agent: answers the last message of a conversation, streaming the text as it is written."""

from src.agents.chat.models import ChatPayload
from src.agents.chat.nodes import reply
from src.agents.chat.state import ChatState
from src.agents.chat.steps import Node
from src.agents.common.deps import AppDeps
from src.agents.common.graph import chain
from src.agents.common.spec import AgentSpec
from src.core.execution import ExecutionName
from src.services.chat.attachment_reader import ChatAttachmentReader
from src.services.chat.code_reply_service import CodeReplyService
from src.services.chat.herdr_chat_service import HerdrChatService
from src.services.feature_flag_service import FeatureFlagService
from src.services.file_content_service import FileContentService


def build_graph(deps: AppDeps):
    return chain(
        ChatState,
        {
            Node.REPLY: reply(
                CodeReplyService(
                    deps.llm,
                    ChatAttachmentReader(FileContentService(deps.settings)),
                    deps.settings,
                    FeatureFlagService(deps.settings),
                    deps.herdr or HerdrChatService(deps.settings),
                )
            ),
        },
    ).compile()


CHAT_AGENT = AgentSpec(
    name=ExecutionName.CHAT,
    label="Chat",
    description="Answer a message in a conversation, given the earlier messages",
    build_graph=build_graph,
    sub_steps=tuple(node.step for node in Node),
    # no text: what is returned is also written to the run record
    output_keys=(
        "finish_reason",
        "reply_characters",
    ),
    input_model=ChatPayload,
)
