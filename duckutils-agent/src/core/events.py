from enum import StrEnum

# How a step or run ended. A parent step takes the worst outcome of its children.
# `failed` = the step could not do its job; failed ITEMS are reported in step_progress, not here.
OUTCOME_RANK = {
    "completed": 0,
    "skipped": 0,
    "needs_review": 1,
    "failed": 2,
}


class EventType(StrEnum):
    """Events sent to the FE over SSE. Every event has: type, thread_id, run_id, seq, ts."""

    RUN_QUEUED = (
        "run_queued"  # workflow, steps, position (1 = next); re-sent when the position changes
    )
    RUN_STARTED = "run_started"  # workflow, steps: step tree of the run (step ids are used by every step_* event)
    WORKFLOW_SELECTED = (
        "workflow_selected"  # intent router picked a workflow; steps: step tree of the workflow
    )
    STEP_STARTED = "step_started"  # step_id, label
    STEP_COMPLETED = "step_completed"  # step_id, outcome: completed | needs_review | failed | skipped, optional message
    STEP_FAILED = "step_failed"  # step_id, error
    STEP_PROGRESS = "step_progress"  # step_id, progress: {total, completed, failed, pending}; only steps with items
    STEP_USAGE = "step_usage"  # step_id, provider-confirmed input/output/total tokens per call
    RUN_USAGE = "run_usage"  # aggregated usage per step
    TOKEN = "token"  # step_id, text
    REVISED = "revised"  # step_id, text: the whole answer as corrected by the reviewer; replaces every token of the reply
    USAGE = "usage"  # input_tokens, output_tokens, total_tokens: of every model call of a chat run so far
    TOOL_CALL = "tool_call"  # step_id, tool, args
    TOOL_RESULT = "tool_result"  # step_id, tool, result (truncated), ok
    CLIENT_TOOL_CALL = "client_tool_call"  # call_id, tool, args, timeout_seconds: the CLI is asked to run a tool (sent as {callId, tool, args, timeoutSeconds})
    BROWSER_REQUEST = "browser_request"  # id, run_id (sent as runId: the same for every request of one run), action, why (an act step only: what it is for, shown in the approval dialog), tab_id, index, text, url (the last four only when set): the frontend is asked to do it in the user's browser (sent as {id, action, tabId, index, text, url}; index is 0-based)
    FILE_READY = "file_ready"  # step_id, file_name, path, content_type: a file made for the user, in the chat-attachments bucket
    ARTIFACT = "artifact"  # step_id, id, type, title, version, action, version_before (updates): a document the assistant made or changed (sent as {artifact: {...}})
    MEMORY = "memory"  # action (add | update | delete), id, category, title, description, content (none of the last four for delete), needs_confirmation: a change to a memory document; the backend saves it
    QUESTION = "question"  # step_id, question, options: the assistant asks the user to pick one; the reply ends after it
    THINKING = "thinking"  # step_id, text: a piece of the model's reasoning, shown while the reply is written; not saved
    TITLE = "title"  # title: a short name for the conversation, made by the Claude agent in its first turn (sent as {title}); the backend renames the conversation with it
    TOOL_STEP = "tool_step"  # tool, kind (steps_planned | a step_* event), and that event's fields: the progress of a tool that runs steps
    RUN_COMPLETED = "run_completed"  # workflow, outcome, results (compact)
    RUN_FAILED = "run_failed"  # error, error_type
    RUN_CANCELLED = "run_cancelled"  # the run was stopped by the user (or by shutdown)


class WebhookEventType(StrEnum):
    """Events sent to the backend webhook. The backend has the same names."""

    TRANSLATION_PDF_CHANGE_STATUS = "TRANSLATION_PDF_CHANGE_STATUS"  # payload: the run record
    PDF_TO_WORD_CHANGE_STATUS = "PDF_TO_WORD_CHANGE_STATUS"  # payload: the run record
