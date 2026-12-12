from pydantic import BaseModel, Field

from src.tools.client.base import ClientTool


class ReadFileInput(BaseModel):
    path: str = Field(
        min_length=1,
        max_length=1024,
        description="File path, relative to the workspace",
    )
    offset: int = Field(default=1, ge=1, description="First line to read, counted from 1")
    limit: int = Field(default=400, ge=1, le=2000, description="Most lines to read")


class ReadFileTool(ClientTool):
    name: str = "read_file"
    description: str = "Read lines of a text file in the user's workspace."
    args_schema: type[BaseModel] = ReadFileInput
