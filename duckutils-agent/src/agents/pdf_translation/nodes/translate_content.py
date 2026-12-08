from pathlib import Path

from langchain_core.runnables import RunnableConfig

from src.agents.common.progress import ItemProgress, tracked_node
from src.agents.pdf_translation.state import PdfTranslationState
from src.agents.pdf_translation.steps import Node
from src.core.logging import get_logger
from src.repositories.pdf_translation_repository import PdfTranslationRepository
from src.services.pdf_translation.translation_service import PdfTranslationService

logger = get_logger(__name__)


def translate_content(translations: PdfTranslationService, repository: PdfTranslationRepository):
    @tracked_node(Node.TRANSLATE_CONTENT.step)
    async def node(state: PdfTranslationState, config: RunnableConfig) -> dict:
        progress = ItemProgress(
            config, Node.TRANSLATE_CONTENT.step, len(state["extracted_content"]["pages"])
        )
        progress.emit()  # 0 of N
        translation_id = state.get("translation_id")

        async def on_page(
            number,
            status,
            page=None,
            elapsed_ms=None,
            error=None,
        ):
            if translation_id:
                fields = {
                    "error": error,
                    "processing_time_ms": elapsed_ms,
                }
                if page:
                    fields["translated_text"] = "\n".join(
                        b["translated_text"] for b in page["text_blocks"]
                    )
                await repository.update_page(
                    translation_id,
                    number,
                    status,
                    **fields,
                )
            if status != "running":
                progress.done(str(number), ok=status == "completed")

        # a retry does not translate again what an earlier run finished: page -> line by line
        done_pages = {}
        recorder = config.get("configurable", {}).get("recorder")
        if recorder and state.get("retry_of"):
            saved = await repository.completed_pages(
                state["retry_of"],
                recorder.owner_id,
                source_language=state["source_language"],
                target_language=state["target_language"],
                storage_key=state.get("local_path") or state.get("source_path"),
                file_size_bytes=Path(state["local_pdf_path"]).stat().st_size,
            )
            for page in state["extracted_content"]["pages"]:
                lines = saved.get(page["page_num"], "").split("\n")
                if page["page_num"] in saved and len(lines) == len(page["text_blocks"]):
                    done_pages[page["page_num"]] = lines
            logger.info("retry_reused_pages", retry_of=state["retry_of"], pages=sorted(done_pages))

        try:
            result = await translations.translate(
                state["extracted_content"],
                state["source_language"],
                state["target_language"],
                on_page=on_page,
                done_pages=done_pages,
            )
        except BaseException:
            # The page that failed is already marked; the others were only stopped
            if translation_id:
                await repository.close_unfinished_pages(translation_id)
            raise
        return {"translated_content": result}

    return node
