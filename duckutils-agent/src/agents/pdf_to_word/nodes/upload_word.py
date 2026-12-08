from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import tracked_node
from src.agents.pdf_to_word.state import PdfToWordState
from src.agents.pdf_to_word.steps import Node
from src.services.pdf_translation.file_service import PdfFileService

_WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def upload_word(files: PdfFileService):
    @tracked_node(Node.UPLOAD_WORD.step)
    async def node(state: PdfToWordState, config: RunnableConfig) -> dict:
        result = await files.upload(
            state["output_word_path"],
            state["target_bucket"],
            state["target_path"],
            state["run_id"],
            content_type=_WORD_TYPE,
        )
        return {
            "status": "completed",
            "target_path": result["target_path"],
            "download_url": result["download_url"],
        }

    return node
