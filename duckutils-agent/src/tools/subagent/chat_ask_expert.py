"""ask_expert: a specialist the chat model delegates a focused question to, in the role it names.

It needs the model of the reply, so it is built for each run and is not in the registry. The leader may
call it several times in one turn, up to `max_calls` in a reply, and the calls run at the same time. Each is
isolated: it sees only the question and the context it is given, has only the web tools it is handed
(never another subagent), and nothing it does is sent to the client.
"""

from datetime import datetime, timezone

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.agents.chat.prompts.expert import EXPERT_PROMPT
from src.agents.common.tool_loop import run_tool_loop
from src.tools.subagent.base import SubagentTool

# searches and pages the expert may go through before it has to answer
_MAX_ROUNDS = 4


class AskExpertInput(BaseModel):
    role: str = Field(
        min_length=2,
        max_length=100,
        description="Who the specialist is, e.g. 'tarot reader', 'historian', 'code reviewer'",
    )
    question: str = Field(
        min_length=3,
        max_length=1000,
        description="One focused question, in the language the user writes in",
    )
    context: str = Field(
        default="",
        max_length=4000,
        description="What the expert must know: the user's situation, level and data. It sees nothing else.",
    )


class ChatAskExpertTool(SubagentTool):
    name: str = "ask_expert"
    description: str = (
        "Ask a specialist, in the role you give it, for in-depth material on one focused question. Call "
        "it several times in one turn for separate kinds of expertise or parts: they work at the same "
        "time, and each sees only what you pass it. Use their material to write your own answer; do "
        "not paste it."
    )
    args_schema: type[BaseModel] = AskExpertInput
    llm: BaseChatModel | object
    tools: list[BaseTool]
    tool_timeout: float
    max_calls: int
    calls: int = 0

    async def _arun(self, role: str, question: str, context: str = "") -> str:
        if self.calls >= self.max_calls:
            return (
                f"This reply already has its {self.max_calls} specialists, so this one was not asked. "
                "Do the rest yourself."
            )
        self.calls += 1  # before the first await: the calls of one round run at the same time
        today = datetime.now(timezone.utc).strftime("%A, %d %B %Y")
        request = f"{question}\n\nContext:\n{context}" if context else question

        async def work() -> str:
            return await run_tool_loop(
                self.llm,
                [SystemMessage(f"{EXPERT_PROMPT.format(role=role)}\nToday is {today} (UTC)."), HumanMessage(request)],
                self.tools,
                # no emit: what the expert writes and reads goes to the leader only
                config={"configurable": {"tool_timeout": self.tool_timeout}},
                step_id=self.name,
                max_iterations=_MAX_ROUNDS,
            )

        answer = await self._attempt(work)  # it only reads, so running it again repeats nothing
        return answer or "The expert returned nothing. Answer from your own knowledge."

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
