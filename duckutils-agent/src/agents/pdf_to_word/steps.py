"""The nodes of the graph and the progress steps shown for them."""

from src.agents.common.steps import AgentNode
from src.core.execution import ExecutionName


class Node(AgentNode, agent_id=ExecutionName.PDF_TO_WORD):
    DOWNLOAD_PDF = ("download_pdf", "Download PDF")
    CONVERT_TO_WORD = ("convert_to_word", "Convert to Word")
    UPLOAD_WORD = ("upload_word", "Upload Word file")
