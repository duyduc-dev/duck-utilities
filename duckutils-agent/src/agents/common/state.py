from typing import Annotated, Any, TypedDict


def merge_dict(current: dict | None, update: dict | None) -> dict:
    """Dict-merging reducer. Pass {"__reset__": True, ...} to replace entirely (used at the start of each run)."""
    current = current or {}
    update = dict(update or {})
    if update.pop("__reset__", False):
        return update
    return {**current, **update}


class WorkflowState(TypedDict, total=False):
    """State shared by the orchestrator and every workflow.

    Each agent's own data lives in `results[<agent name>]`,
    so any workflow can chain agents without changing the schema.
    """

    message: str                                   # the user's original request
    user_id: str
    run_id: str                                    # id of this run (also the SSE run_id)
    payload: dict                                  # workflow-specific input, validated against its input_model
    workflow: str | None                           # workflow specified by the user or chosen by the router
    results: Annotated[dict[str, Any], merge_dict]  # per-agent results
    steps: Annotated[dict[str, str], merge_dict]    # step_id -> completed


class AgentState(TypedDict, total=False):
    """State for a single agent."""

    # Input from workflow
    message: str
    user_id: str
    run_id: str
    local_path: str | None  # Local file path (alternative to S3)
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