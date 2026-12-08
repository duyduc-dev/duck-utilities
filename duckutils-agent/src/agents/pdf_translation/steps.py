"""The nodes of the graph and the progress steps shown for them."""

from src.agents.common.steps import AgentNode
from src.core.execution import ExecutionName


class Node(AgentNode, agent_id=ExecutionName.PDF_TRANSLATION):
    DOWNLOAD_PDF = ("download_pdf", "Download PDF")
    EXTRACT_CONTENT = ("extract_pdf_content", "Extract Content")
    TRANSLATE_CONTENT = ("translate_content", "Translate Content")
    REBUILD_PDF = ("rebuild_pdf", "Rebuild PDF")
    UPLOAD_PDF = ("upload_pdf", "Upload PDF")
