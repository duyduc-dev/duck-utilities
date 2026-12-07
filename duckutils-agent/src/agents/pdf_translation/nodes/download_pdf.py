from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import tracked_node
from src.agents.pdf_translation.state import PdfTranslationState
from src.agents.pdf_translation.steps import Node
from src.services.pdf_translation.file_service import PdfFileService


def download_pdf(files: PdfFileService):
    @tracked_node(Node.DOWNLOAD_PDF.step)
    async def node(state: PdfTranslationState, config: RunnableConfig) -> dict:
        result = await files.download(
            source_bucket=state.get("source_bucket"),
            source_path=state.get("source_path"),
            local_path=state.get("local_path"),
        )
        return {"local_pdf_path": result["local_path"]}

    return node
