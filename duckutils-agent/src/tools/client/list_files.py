from pydantic import BaseModel, Field

from src.tools.client.base import ClientTool


class ListFilesInput(BaseModel):
    path: str = Field(
        default=".",
        min_length=1,
        max_length=1024,
        description="Folder, relative to the workspace",
    )


class ListFilesTool(ClientTool):
    name: str = "list_files"
    description: str = "List the files and folders in a folder of the user's workspace."
    args_schema: type[BaseModel] = ListFilesInput
