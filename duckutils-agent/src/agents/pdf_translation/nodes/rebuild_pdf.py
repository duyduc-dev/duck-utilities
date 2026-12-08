from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import tracked_node
from src.agents.pdf_translation.state import PdfTranslationState
from src.agents.pdf_translation.steps import Node
from src.services.pdf_translation.document_service import PdfDocumentService


def rebuild_pdf(documents: PdfDocumentService):
    @tracked_node(Node.REBUILD_PDF.step)
    async def node(state: PdfTranslationState, config: RunnableConfig) -> dict:
        result = await documents.rebuild(state["local_pdf_path"], state["translated_content"])
        return {"output_pdf_path": result["output_path"]}

    return node
