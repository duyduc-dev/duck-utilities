"""PDF Translation Agent - translates PDF while preserving layout."""
from dataclasses import dataclass
from typing import Any
from langgraph.graph import END, START, StateGraph

from src.agents.common.deps import AppDeps
from src.agents.common.spec import AgentSpec
from src.agents.common.state import AgentState
from src.agents.common.steps import Step
from src.tools.pdf.pdf_tools import (
    download_pdf,
    extract_pdf_content,
    translate_content,
    rebuild_pdf,
    upload_pdf,
)


# Sub-steps for the PDF translation agent
DOWNLOAD_STEP = Step("download_pdf", "Download PDF")
EXTRACT_STEP = Step("extract_pdf_content", "Extract Content")
TRANSLATE_STEP = Step("translate_content", "Translate Content")
REBUILD_STEP = Step("rebuild_pdf", "Rebuild PDF")
UPLOAD_STEP = Step("upload_pdf", "Upload PDF")


def build_graph(deps: AppDeps):
    """Build the PDF translation agent graph."""

    async def download_node(state: AgentState) -> AgentState:
        result = await download_pdf(
            source_bucket=state.get("source_bucket"),
            source_path=state.get("source_path"),
            local_path=state.get("local_path"),
            settings=deps.settings
        )
        return {**state, "local_pdf_path": result["local_path"], "steps": {**state.get("steps", {}), "download_pdf": "completed"}}

    async def extract_node(state: AgentState) -> AgentState:
        result = await extract_pdf_content(state["local_pdf_path"])
        return {**state, "extracted_content": result, "steps": {**state.get("steps", {}), "extract_pdf_content": "completed"}}

    async def translate_node(state: AgentState) -> AgentState:
        result = await translate_content(
            state["extracted_content"],
            state["source_language"],
            state["target_language"],
            deps.settings
        )
        return {**state, "translated_content": result, "steps": {**state.get("steps", {}), "translate_content": "completed"}}

    async def rebuild_node(state: AgentState) -> AgentState:
        result = await rebuild_pdf(
            state["local_pdf_path"],
            state["translated_content"],
            state["target_language"]
        )
        return {**state, "output_pdf_path": result["output_path"], "steps": {**state.get("steps", {}), "rebuild_pdf": "completed"}}

    async def upload_node(state: AgentState) -> AgentState:
        result = await upload_pdf(
            state["output_pdf_path"],
            state["target_bucket"],
            state["target_path"],
            deps.settings
        )
        return {
            **state,
            "status": "completed",
            "download_url": result["download_url"],
            "pages_translated": len(state.get("extracted_content", {}).get("pages", [])),
            "steps": {**state.get("steps", {}), "upload_pdf": "completed"},
        }

    g = StateGraph(AgentState)
    g.add_node("download_pdf", download_node)
    g.add_node("extract_pdf_content", extract_node)
    g.add_node("translate_content", translate_node)
    g.add_node("rebuild_pdf", rebuild_node)
    g.add_node("upload_pdf", upload_node)

    g.add_edge(START, "download_pdf")
    g.add_edge("download_pdf", "extract_pdf_content")
    g.add_edge("extract_pdf_content", "translate_content")
    g.add_edge("translate_content", "rebuild_pdf")
    g.add_edge("rebuild_pdf", "upload_pdf")
    g.add_edge("upload_pdf", END)

    return g.compile()


PDF_TRANSLATION_AGENT = AgentSpec(
    name="pdf_translation",
    label="PDF Translation",
    build_graph=build_graph,
    sub_steps=(DOWNLOAD_STEP, EXTRACT_STEP, TRANSLATE_STEP, REBUILD_STEP, UPLOAD_STEP),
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
    description="Translate a PDF document from one language to another while preserving layout",
    requires_llm=True,
    input_mode="file",
)