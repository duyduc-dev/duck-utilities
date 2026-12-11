"""The tool a model calls to translate a PDF."""

import uuid
from typing import Callable

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.agents.common.deps import AppDeps
from src.agents.pdf_translation.agent import PDF_TRANSLATION_AGENT
from src.core.config import Settings, get_settings
from src.tools.registry import register


class TranslatePdfInput(BaseModel):
    source_path: str = Field(
        min_length=1,
        description="PDF file to translate",
    )
    target_language: str = Field(
        min_length=1,
        max_length=10,
        description="Language code, e.g. 'vi'",
    )
    target_path: str = Field(
        min_length=1,
        description="File name for the translated PDF",
    )
    source_language: str = Field(
        default="auto",
        max_length=10,
        description="Language code, or 'auto'",
    )
    source_bucket: str | None = Field(
        default=None,
        description="Bucket of the source file",
    )
    target_bucket: str = Field(
        default="output",
        min_length=1,
        description="Bucket for the result",
    )


class TranslatePdfTool(BaseTool):
    """Runs the PDF translation agent, so the model never has to order its steps."""

    name: str = "translate_pdf"
    description: str = (
        "Translate a PDF into another language, keeping its layout. Takes several minutes."
    )
    args_schema: type[BaseModel] = TranslatePdfInput
    # run_tool_loop reads this: a long paper takes far more than the usual tool timeout
    metadata: dict = {"timeout_seconds": 1800}
    settings: Settings | None = None
    # gets the step events of the translation (step_started, step_progress, ...); the chat shows them
    emit: Callable[..., None] | None = None

    async def _arun(self, **arguments) -> dict:
        graph = PDF_TRANSLATION_AGENT.build_graph(AppDeps(settings=self.settings or get_settings()))
        config = {"configurable": {"emit": self.emit}} if self.emit else None
        result = await graph.ainvoke(
            {
                **arguments,
                "run_id": uuid.uuid4().hex,
            },
            config=config,
        )
        return {
            key: result.get(key)
            for key in ("status", "pages_translated", "target_path", "download_url")
        }

    def _run(self, **arguments) -> dict:
        raise NotImplementedError("translate_pdf is async: use ainvoke")


register(TranslatePdfTool())
