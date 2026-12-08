"""PDF translation agent: download, extract, translate, rebuild, upload."""

from src.agents.common.deps import AppDeps
from src.agents.common.graph import chain
from src.agents.common.spec import AgentSpec
from src.agents.pdf_translation.nodes import (
    download_pdf,
    extract_content,
    rebuild_pdf,
    translate_content,
    upload_pdf,
)
from src.agents.pdf_translation.state import PdfTranslationState
from src.agents.pdf_translation.steps import Node
from src.core.execution import ExecutionName
from src.repositories.pdf_translation_repository import PdfTranslationRepository
from src.services.pdf_translation.document_service import PdfDocumentService
from src.services.pdf_translation.file_service import PdfFileService
from src.services.pdf_translation.translation_service import PdfTranslationService


def build_graph(deps: AppDeps):
    files = PdfFileService(deps.settings)
    documents = PdfDocumentService()
    translations = PdfTranslationService(deps.settings)
    repository = PdfTranslationRepository()
    return chain(
        PdfTranslationState,
        {
            Node.DOWNLOAD_PDF: download_pdf(files),
            Node.EXTRACT_CONTENT: extract_content(documents, repository),
            Node.TRANSLATE_CONTENT: translate_content(translations, repository),
            Node.REBUILD_PDF: rebuild_pdf(documents),
            Node.UPLOAD_PDF: upload_pdf(files, repository),
        },
    ).compile()


PDF_TRANSLATION_AGENT = AgentSpec(
    name=ExecutionName.PDF_TRANSLATION,
    label="PDF Translation",
    description="Translate a PDF document from one language to another while preserving layout",
    build_graph=build_graph,
    sub_steps=tuple(node.step for node in Node),
    output_keys=(
        "status",
        "source_bucket",
        "source_path",
        "target_bucket",
        "target_path",
        "source_language",
        "target_language",
        "pages_translated",
        "download_url",
        "error",
    ),
    input_mode="file",
    requires_llm=True,
)
