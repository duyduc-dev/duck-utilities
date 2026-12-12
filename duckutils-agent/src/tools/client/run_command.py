from pydantic import BaseModel, Field

from src.tools.client.base import ClientTool


class RunCommandInput(BaseModel):
    command: str = Field(min_length=1, max_length=10_000, description="Shell command")
    cwd: str = Field(
        default=".",
        min_length=1,
        max_length=1024,
        description="Folder to run it in, relative to the workspace",
    )


class RunCommandTool(ClientTool):
    name: str = "run_command"
    description: str = (
        "Propose a shell command to run on the user's machine. The user sees it and may refuse it. "
        "It cannot take input, so use non-interactive options."
    )
    args_schema: type[BaseModel] = RunCommandInput
