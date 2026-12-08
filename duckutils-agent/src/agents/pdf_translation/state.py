from typing import Annotated, TypedDict

from src.agents.common.state import merge_dict


class PdfTranslationState(TypedDict, total=False):
    """What the nodes of the PDF translation agent pass on."""

    # Input from workflow
    message: str
    user_id: str
    run_id: str
    local_path: str | None  # Local file path (local mode)
    source_bucket: str
    source_path: str
    source_language: str
    target_language: str
    target_bucket: str
    target_path: str
    options: dict
    retry_of: str | None  # run_id whose translated pages are reused

    # Internal state
    translation_id: str | None  # pdf_translations.id
    local_pdf_path: str
    extracted_content: dict
    translated_content: dict
    output_pdf_path: str

    # Output
    status: str
    download_url: str
    pages_translated: int
    error: str

    # Steps
    steps: Annotated[dict[str, str], merge_dict]
