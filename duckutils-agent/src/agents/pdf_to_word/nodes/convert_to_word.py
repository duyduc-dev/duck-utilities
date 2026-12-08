from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import tracked_node
from src.agents.pdf_to_word.state import PdfToWordState
from src.agents.pdf_to_word.steps import Node
from src.services.pdf_to_word.conversion_service import PdfToWordService


def convert_to_word(converter: PdfToWordService):
    @tracked_node(Node.CONVERT_TO_WORD.step)
    async def node(state: PdfToWordState, config: RunnableConfig) -> dict:
        result = await converter.convert(state["local_pdf_path"], state["source_language"])
        return {
            "output_word_path": result["output_path"],
            "page_count": result["page_count"],
            "scanned_pages": result["scanned_pages"],
        }

    return node
