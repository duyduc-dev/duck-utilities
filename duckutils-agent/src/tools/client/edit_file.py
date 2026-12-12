from pydantic import BaseModel, Field

from src.tools.client.base import ClientTool


class EditFileInput(BaseModel):
    path: str = Field(
        min_length=1,
        max_length=1024,
        description="File path, relative to the workspace",
    )
    old_text: str = Field(
        max_length=50_000,
        description="Exact text to replace; it must occur once. Empty: create a new file",
    )
    new_text: str = Field(max_length=100_000, description="Text to put in its place")


class EditFileTool(ClientTool):
    name: str = "edit_file"
    description: str = (
        "Propose a change to a file in the user's workspace. The user sees the change and may "
        "refuse it. Read the file first, and keep old_text as short as it can be while occurring "
        "only once."
    )
    args_schema: type[BaseModel] = EditFileInput
