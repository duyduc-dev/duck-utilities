"""The reply of CLI coding mode: the model works on the user's machine through client tools."""

from datetime import datetime, timezone

from langchain_core.runnables import RunnableConfig

from src.agents.chat.prompts.code import CODE_PROMPT
from src.agents.chat.prompts.memory import MEMORY_READ_RULES
from src.agents.common.llm import get_llm
from src.agents.common.progress import get_emit
from src.agents.common.tool_loop import run_tool_loop
from src.core.events import EventType
from src.core.logging import get_logger
from src.services.chat.reply_service import (
    ChatReplyService,
    to_langchain_messages,
    with_memory,
)
from src.tools.client.broker import ClientToolBroker
from src.tools.client.edit_file import EditFileTool
from src.tools.client.list_files import ListFilesTool
from src.tools.client.read_file import ReadFileTool
from src.tools.client.run_command import RunCommandTool
from src.tools.memory.chat_memory import ChatReadMemoryTool, MemorySession
from src.tools.registry import get_tools
from src.tools.user.chat_ask_user import ChatAskUserTool

logger = get_logger(__name__)

# Server tools that reach nothing outside and change nothing. No web tools: they would send
# what the model read on the user's machine to any address, with nobody asked.
_SAFE_TOOLS = ("calculator", "current_time")
_CLIENT_TOOLS = {
    "read_file": ReadFileTool,
    "list_files": ListFilesTool,
    "edit_file": EditFileTool,
    "run_command": RunCommandTool,
}
# the loop's own timeout comes after the broker's, so the broker's message is what the model reads
_LOOP_MARGIN_SECONDS = 5


class CodeReplyService(ChatReplyService):
    """Everything ChatReplyService does, and `answer_with_client_tools`."""

    async def answer_with_client_tools(
        self,
        turns: list[dict],
        model_id: str | None,
        *,
        broker: ClientToolBroker,
        config: RunnableConfig,
        step_id: str,
        memory: dict | None = None,
        run_id: str | None = None,
    ) -> str:
        """The final text. The run service has checked that the model can call tools.

        `memory` is only read here: the CLI shows no memory events, so a change could be neither
        confirmed nor undone. read_memory and search_chats are offered, save and delete are not.
        """
        info = await self.llm.catalog.resolve(model_id)
        emit = get_emit(config)
        tools = get_tools([name for name in self.tool_names if name in _SAFE_TOOLS])

        # the tools of the user's machine that this run asked for
        loop_timeout = broker.timeout_seconds + _LOOP_MARGIN_SECONDS
        tools += [
            _CLIENT_TOOLS[name](
                broker=broker,
                emit=emit,
                metadata={"timeout_seconds": loop_timeout},
            )
            for name in broker.tool_names
        ]

        if "ask_user" in self.tool_names:

            def on_question(question: str, options: list[str]) -> None:
                emit(EventType.TOKEN, step_id=step_id, text=question)
                emit(EventType.QUESTION, step_id=step_id, question=question, options=options)

            tools.append(ChatAskUserTool(on_question=on_question))

        memory_tools = []
        if memory is not None:
            session = MemorySession(memory.get("documents") or [])
            memory_tools = self.tool_builder.memory_tools(session, (ChatReadMemoryTool,))
            tools += memory_tools + self.tool_builder.search_tools(memory, run_id)

        # the date goes last: the fixed part comes first, so it can be cached
        today = datetime.now(timezone.utc).strftime("%A, %d %B %Y")
        system_prompt = f"{CODE_PROMPT}\nToday is {today} (UTC)."
        if memory_tools:
            system_prompt = f"{system_prompt}\n\n{MEMORY_READ_RULES}"
        system_prompt = with_memory(system_prompt, memory)
        messages = to_langchain_messages(await self._messages(turns, system_prompt=system_prompt))

        async def run(thinking: bool) -> str:
            return await run_tool_loop(
                get_llm(self.settings, model=info.name, thinking=thinking),
                messages,
                tools,
                config=config,
                step_id=step_id,
                max_iterations=self.settings.code_max_tool_rounds,
            )

        if not self.settings.chat_thinking_budget_tokens:
            return await run(thinking=False)

        try:
            return await run(thinking=True)
        except Exception as exc:
            # a second run would ask for the same edits and commands again
            if broker.calls_made or "thinking" not in str(exc).lower():
                raise
            logger.warning("thinking_refused", model=info.name, error=str(exc)[:200])
            return await run(thinking=False)
