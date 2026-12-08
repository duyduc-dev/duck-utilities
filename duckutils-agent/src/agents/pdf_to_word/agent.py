"""PDF to Word agent: download, convert, upload. No model is used."""

from src.agents.common.deps import AppDeps
from src.agents.common.graph import chain
from src.agents.common.spec import AgentSpec
from src.agents.pdf_to_word.nodes import convert_to_word, download_pdf, upload_word
from src.agents.pdf_to_word.state import PdfToWordState
from src.agents.pdf_to_word.steps import Node
from src.core.execution import ExecutionName
from src.services.pdf_to_word.conversion_service import PdfToWordService
from src.services.pdf_translation.file_service import PdfFileService


def build_graph(deps: AppDeps):
    files = PdfFileService(deps.settings)
    return chain(
        PdfToWordState,
        {
            Node.DOWNLOAD_PDF: download_pdf(files),
            Node.CONVERT_TO_WORD: convert_to_word(PdfToWordService(deps.settings)),
            Node.UPLOAD_WORD: upload_word(files),
        },
    ).compile()


PDF_TO_WORD_AGENT = AgentSpec(
    name=ExecutionName.PDF_TO_WORD,
    label="PDF to Word",
    description="Convert a PDF document into an editable Word (.docx) file",
    build_graph=build_graph,
    sub_steps=tuple(node.step for node in Node),
    output_keys=(
        "status",
        "source_bucket",
        "source_path",
        "target_bucket",
        "target_path",
        "page_count",
        "scanned_pages",
        "download_url",
        "error",
    ),
    input_mode="file",
    requires_llm=False,
)
