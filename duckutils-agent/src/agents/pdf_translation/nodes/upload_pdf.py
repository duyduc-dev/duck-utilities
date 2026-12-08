from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import tracked_node
from src.agents.pdf_translation.state import PdfTranslationState
from src.agents.pdf_translation.steps import Node
from src.repositories.pdf_translation_repository import PdfTranslationRepository
from src.services.pdf_translation.file_service import PdfFileService


def upload_pdf(files: PdfFileService, repository: PdfTranslationRepository):
    @tracked_node(Node.UPLOAD_PDF.step)
    async def node(state: PdfTranslationState, config: RunnableConfig) -> dict:
        result = await files.upload(
            state["output_pdf_path"],
            state["target_bucket"],
            state["target_path"],
            state["run_id"],
        )
        if state.get("translation_id"):
            await repository.set_output(
                state["translation_id"], f"{state['target_bucket']}/{result['target_path']}"
            )
        return {
            "status": "completed",
            "target_path": result["target_path"],
            "download_url": result["download_url"],
            "pages_translated": len(state.get("extracted_content", {}).get("pages", [])),
        }

    return node
