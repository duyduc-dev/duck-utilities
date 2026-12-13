"""ask_illustrator: a subagent that writes the image prompt and draws one illustration for the reply.

It needs the model of the reply and the run's generate_image tool, so it is built for each run and is
not in the registry. One illustration per reply: more are only for a user who asks, through generate_image.
"""

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.agents.chat.prompts.illustrator import ILLUSTRATOR_PROMPT
from src.agents.common.retry import invoke_model
from src.tools.image.chat_generate_image import PROMPT_MAX_CHARACTERS
from src.tools.subagent.base import SubagentTool


class AskIllustratorInput(BaseModel):
    subject: str = Field(
        min_length=3,
        max_length=1000,
        description="What to illustrate",
    )
    context: str = Field(
        default="",
        max_length=4000,
        description="What the picture is for and what it should help the reader see",
    )


class ChatAskIllustratorTool(SubagentTool):
    name: str = "ask_illustrator"
    description: str = (
        "Ask an illustrator for one picture that makes your answer clearer. It writes the image prompt "
        "and the picture is shown to the user with your reply, so do not write a link to it. At most "
        "once per reply."
    )
    args_schema: type[BaseModel] = AskIllustratorInput
    llm: BaseChatModel | object
    image_tool: BaseTool
    used: bool = False

    async def _arun(self, subject: str, context: str = "") -> str:
        if self.used:
            return (
                "This reply already has its illustration. Only if the user asked for more pictures, "
                "call generate_image."
            )
        self.used = True  # before the first await: two calls of one round run at the same time
        drawn = drawing = False
        request = f"Illustrate: {subject}\n\nContext:\n{context}" if context else f"Illustrate: {subject}"

        async def work() -> str:
            nonlocal drawn, drawing
            ai = await invoke_model(
                self.llm.bind_tools([self.image_tool]),
                [SystemMessage(ILLUSTRATOR_PROMPT), HumanMessage(request)],
            )
            calls = [c for c in ai.tool_calls if c["name"] == self.image_tool.name]
            if not calls:
                return "The illustrator made no picture. Answer without one."
            # a model often writes more than the image tool takes: cut it rather than lose the picture
            arguments = {**calls[0]["args"], "prompt": calls[0]["args"]["prompt"][:PROMPT_MAX_CHARACTERS]}
            drawing = True
            result = await self.image_tool.ainvoke(arguments)
            if not isinstance(result, dict):  # the image tool says why as text
                return result
            drawn = True
            return f"The illustration is attached to this reply. It was drawn from: {arguments['prompt']}"

        try:
            # once the picture is being drawn, a second try could make a second one
            return await self._attempt(work, may_retry=lambda: not drawing)
        finally:
            self.used = drawn  # a failed try does not use up the picture

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
