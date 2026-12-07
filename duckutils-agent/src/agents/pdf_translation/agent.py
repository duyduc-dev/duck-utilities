"""PDF Translation Agent - translates PDF while preserving layout."""
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph

from src.agents.common.deps import AppDeps
from src.agents.common.progress import ItemProgress, tracked_node
from src.agents.common.spec import AgentSpec
from src.agents.common.state import AgentState
from src.agents.common.steps import Step
from src.core.logging import get_logger
from src.services import pdf_translation_store as store
from src.tools.pdf.pdf_tools import (
    download_pdf,
    extract_pdf_content,
    translate_content,
    rebuild_pdf,
    upload_pdf,
)


logger = get_logger(__name__)

# Sub-steps for the PDF translation agent
DOWNLOAD_STEP = Step("download_pdf", "Download PDF")
EXTRACT_STEP = Step("extract_pdf_content", "Extract Content")
TRANSLATE_STEP = Step("translate_content", "Translate Content")
REBUILD_STEP = Step("rebuild_pdf", "Rebuild PDF")
UPLOAD_STEP = Step("upload_pdf", "Upload PDF")


def build_graph(deps: AppDeps):
    """Build the PDF translation agent graph."""

    @tracked_node(DOWNLOAD_STEP)
    async def download_node(state: AgentState, config: RunnableConfig) -> AgentState:
        result = await download_pdf(
            source_bucket=state.get("source_bucket"),
            source_path=state.get("source_path"),
            local_path=state.get("local_path"),
            settings=deps.settings
        )
        return {**state, "local_pdf_path": result["local_path"], "steps": {**state.get("steps", {}), "download_pdf": "completed"}}

    @tracked_node(EXTRACT_STEP)
    async def extract_node(state: AgentState, config: RunnableConfig) -> AgentState:
        result = await extract_pdf_content(state["local_pdf_path"])
        translation_id = None
        recorder = config.get("configurable", {}).get("recorder")  # absent in scripts and tests
        if recorder:
            source_key = state.get("local_path") or state.get("source_path")
            translation_id = str(await store.create_translation(
                [(p["page_num"], "\n".join(b["text"] for b in p["text_blocks"])) for p in result["pages"]],
                job_id=recorder.job_id,
                user_id=recorder.owner_id,
                source_language=state["source_language"],
                target_language=state["target_language"],
                original_filename=Path(source_key).name,
                file_size_bytes=Path(state["local_pdf_path"]).stat().st_size,
                storage_bucket=state.get("source_bucket") or "local",
                storage_key=source_key,
            ))
        return {**state, "translation_id": translation_id, "extracted_content": result, "steps": {**state.get("steps", {}), "extract_pdf_content": "completed"}}

    @tracked_node(TRANSLATE_STEP)
    async def translate_node(state: AgentState, config: RunnableConfig) -> AgentState:
        progress = ItemProgress(config, TRANSLATE_STEP, len(state["extracted_content"]["pages"]))
        progress.emit()  # 0 of N
        translation_id = state.get("translation_id")

        async def on_page(number, status, page=None, elapsed_ms=None, error=None):
            if translation_id:
                fields = {"error": error, "processing_time_ms": elapsed_ms}
                if page:
                    fields["translated_text"] = "\n".join(b["translated_text"] for b in page["text_blocks"])
                await store.update_page(translation_id, number, status, **fields)
            if status != "running":
                progress.done(str(number), ok=status == "completed")

        done_pages = {}
        recorder = config.get("configurable", {}).get("recorder")
        if recorder and state.get("retry_of"):
            source_key = state.get("local_path") or state.get("source_path")
            saved = await store.completed_pages(
                state["retry_of"], recorder.owner_id,
                source_language=state["source_language"],
                target_language=state["target_language"],
                storage_key=source_key,
                file_size_bytes=Path(state["local_pdf_path"]).stat().st_size,
            )
            for page in state["extracted_content"]["pages"]:
                lines = saved.get(page["page_num"], "").split("\n")
                if page["page_num"] in saved and len(lines) == len(page["text_blocks"]):
                    done_pages[page["page_num"]] = lines
            logger.info("retry_reused_pages", retry_of=state["retry_of"], pages=sorted(done_pages))

        try:
            result = await translate_content(
                state["extracted_content"],
                state["source_language"],
                state["target_language"],
                deps.settings,
                on_page=on_page,
                done_pages=done_pages,
            )
        except BaseException:
            # The page that failed is already marked; the others were only stopped
            if translation_id:
                await store.close_unfinished_pages(translation_id)
            raise
        return {**state, "translated_content": result, "steps": {**state.get("steps", {}), "translate_content": "completed"}}

    @tracked_node(REBUILD_STEP)
    async def rebuild_node(state: AgentState, config: RunnableConfig) -> AgentState:
        result = await rebuild_pdf(
            state["local_pdf_path"],
            state["translated_content"],
            state["target_language"]
        )
        return {**state, "output_pdf_path": result["output_path"], "steps": {**state.get("steps", {}), "rebuild_pdf": "completed"}}

    @tracked_node(UPLOAD_STEP)
    async def upload_node(state: AgentState, config: RunnableConfig) -> AgentState:
        result = await upload_pdf(
            state["output_pdf_path"],
            state["target_bucket"],
            state["target_path"],
            state["run_id"],
            deps.settings
        )
        if state.get("translation_id"):
            await store.set_output(state["translation_id"], f'{state["target_bucket"]}/{result["target_path"]}')
        return {
            **state,
            "status": "completed",
            "target_path": result["target_path"],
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