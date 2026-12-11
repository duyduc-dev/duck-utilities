"""ask_user for the chat: asks the user to pick one of some options, and ends the reply.

It needs the run to show the question, so it is built for each run and is not in the registry. The reply
stops after this tool: the client shows the options (and, always last, a way to write something else),
and the choice comes back as the user's next message.
"""

from typing import Callable

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field


class AskUserInput(BaseModel):
    question: str = Field(
        min_length=1,
        max_length=500,
        description="The question for the user, in the language the user writes in",
    )
    options: list[str] = Field(
        min_length=2,
        max_length=6,
        description=(
            "The answers the user can pick, each short and different from the others. Do not add "
            "an 'other' option: the app always adds one where the user can write their own answer."
        ),
    )


class ChatAskUserTool(BaseTool):
    name: str = "ask_user"
    description: str = (
        "Ask the user to choose between options when you need a decision you cannot make yourself "
        "(a preference, a missing detail, an ambiguous request). The question is shown to the user "
        "with the options, and your reply ends here: do not write anything after calling it and do "
        "not repeat the question. The user's choice comes back as their next message. Do not use it "
        "for something you can decide or look up."
    )
    args_schema: type[BaseModel] = AskUserInput
    metadata: dict = {"ends_turn": True}
    on_question: Callable[[str, list[str]], None]  # called with the question and its options

    async def _arun(self, question: str, options: list[str]) -> str:
        # the same option twice, or a blank one, is only noise for the user
        unique_options = list(dict.fromkeys(option.strip() for option in options if option.strip()))
        if len(unique_options) < 2:
            raise ValueError("Give at least two different options.")  # the model sees it and retries

        self.on_question(question, unique_options)
        return "The question is shown to the user. Stop here and wait for their answer."

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
