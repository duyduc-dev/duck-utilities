from pathlib import Path

from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import tracked_node
from src.agents.pdf_translation.state import PdfTranslationState
from src.agents.pdf_translation.steps import Node
from src.repositories.pdf_translation_repository import PdfTranslationRepository
from src.services.pdf_translation.document_service import PdfDocumentService


def extract_content(documents: PdfDocumentService, repository: PdfTranslationRepository):
    @tracked_node(Node.EXTRACT_CONTENT.step)
    async def node(state: PdfTranslationState, config: RunnableConfig) -> dict:
        result = await documents.extract(state["local_pdf_path"], state["source_language"])
        translation_id = None
        recorder = config.get("configurable", {}).get("recorder")  # absent in scripts and tests
        if recorder:
            source_key = state.get("local_path") or state.get("source_path")
            translation_id = str(
                await repository.create_translation(
                    [
                        (p["page_num"], "\n".join(b["text"] for b in p["text_blocks"]))
                        for p in result["pages"]
                    ],
                    job_id=recorder.job_id,
                    user_id=recorder.owner_id,
                    source_language=state["source_language"],
                    target_language=state["target_language"],
                    original_filename=Path(source_key).name,
                    file_size_bytes=Path(state["local_pdf_path"]).stat().st_size,
                    storage_bucket=state.get("source_bucket") or "local",
                    storage_key=source_key,
                )
            )
        return {
            "translation_id": translation_id,
            "extracted_content": result,
        }

    return node
