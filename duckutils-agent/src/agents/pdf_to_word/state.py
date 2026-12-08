from typing import Annotated, TypedDict

from src.agents.common.state import merge_dict


class PdfToWordState(TypedDict, total=False):
    """What the nodes of the PDF to Word agent pass on."""

    # Input from workflow
    message: str
    user_id: str
    run_id: str
    local_path: str | None  # Local file path (local mode)
    source_bucket: str
    source_path: str
    source_language: str
    target_bucket: str
    target_path: str

    # Internal state
    local_pdf_path: str
    output_word_path: str

    # Output
    status: str
    download_url: str
    page_count: int
    scanned_pages: int
    error: str

    # Steps
    steps: Annotated[dict[str, str], merge_dict]
