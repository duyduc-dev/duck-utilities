"""translate_pdf for the chat: it can only translate a PDF the user attached to this conversation.

The model never sees storage paths, and it cannot name a file of another user. This tool is
built for each run, so it is not in the registry. The translated PDF is saved in the chat
attachments bucket and reported through `on_file`, so the user gets it as a download on the reply.
"""

import uuid
from typing import Callable

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.agents.pdf_translation.agent import PDF_TRANSLATION_AGENT
from src.core.config import Settings
from src.tools.pdf.translate_pdf import TranslatePdfTool

# the bucket of the backend's chat attachments (ConversationAttachmentService.BUCKET)
_CHAT_BUCKET = "chat-attachments"


class ChatTranslatePdfInput(BaseModel):
    file_name: str = Field(
        min_length=1,
        max_length=255,
        description="Name of a PDF the user attached, exactly as shown",
    )
    target_language: str = Field(
        min_length=1,
        max_length=10,
        description="Language code, e.g. 'vi'",
    )
    source_language: str = Field(
        default="auto",
        max_length=10,
        description="Language code, or 'auto'",
    )


class ChatTranslatePdfTool(BaseTool):
    name: str = "translate_pdf"
    description: str = "Translate a PDF the user attached into another language, keeping its layout (takes minutes); the result is attached to your reply."
    args_schema: type[BaseModel] = ChatTranslatePdfInput
    metadata: dict = {"timeout_seconds": 1800}
    settings: Settings
    pdfs: dict[str, dict]  # file name -> attachment of this conversation
    on_file: Callable[[dict], None]  # called with the file made for the user
    on_progress: Callable[[str, dict], None]  # called with the kind and fields of each step event

    async def _arun(
        self,
        file_name: str,
        target_language: str,
        source_language: str = "auto",
    ) -> dict | str:
        pdf = self.pdfs.get(file_name)
        if pdf is None:
            return f"No attached PDF named '{file_name}'. Attached PDFs: {sorted(self.pdfs)}"

        # the steps first, so the chat can show the ones still waiting
        self.on_progress(
            "steps_planned",
            {
                "steps": [
                    {"id": step.id, "label": step.label} for step in PDF_TRANSLATION_AGENT.sub_steps
                ]
            },
        )

        # no folders in the name: the backend upload refuses "/"
        path = f"{uuid.uuid4()}.pdf"
        result = await TranslatePdfTool(
            settings=self.settings,
            emit=lambda kind, **fields: self.on_progress(str(kind), fields),
        ).ainvoke(
            {
                "source_path": pdf["path"],
                "source_bucket": pdf["bucket"],
                "target_path": path,
                "target_bucket": _CHAT_BUCKET,
                "target_language": target_language,
                "source_language": source_language,
            }
        )
        if result.get("status") != "completed":
            return result

        stem = file_name.rsplit(".", 1)[0]
        self.on_file(
            {
                "file_name": f"{stem} ({target_language}).pdf",
                "path": result["target_path"],
                "content_type": "application/pdf",
            }
        )
        return {
            "status": "completed",
            "pages_translated": result.get("pages_translated"),
            "note": "The translated PDF is attached to this reply. Do not write a link to it.",
        }

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
