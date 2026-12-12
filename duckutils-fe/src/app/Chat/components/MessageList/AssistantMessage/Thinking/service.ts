import type { ToolCall } from "@/api/chat/models";
import type { Job } from "@/api/jobs/models";
import { TOOL_LABELS } from "./constants";

export function labelOf(call: ToolCall, running: boolean): string {
  const labels = TOOL_LABELS[call.tool] ?? {
    running: `Using ${call.tool}`,
    done: `Used ${call.tool}`,
  };
  return running ? labels.running : labels.done;
}

export function detailOf(call: ToolCall): string {
  const { expression, file_name: fileName, timezone, query, url, prompt, title } = call.args;
  const value = [expression, fileName, timezone, query, url, prompt, title].find(
    (item) => typeof item === "string",
  );
  return typeof value === "string" ? value : "";
}

/** "Thinking" while nothing has come yet; once text is written the line sums up what was done. */
export function buildSummary(calls: ToolCall[], active: boolean, hasContent: boolean): string {
  const runningCall = active ? calls.find((call) => call.status === "running") : undefined;
  if (runningCall) return labelOf(runningCall, true);
  if (active && !hasContent) return "Thinking";
  if (calls.length === 0) return "Thought it through";
  if (calls.length === 1) return labelOf(calls[0], false);
  return `Used ${calls.length} tools`;
}

export function isThinkingAnimated(calls: ToolCall[], active: boolean, hasContent: boolean) {
  const hasRunningCall = active && calls.some((call) => call.status === "running");
  return hasRunningCall || (active && !hasContent);
}

/** StepList reads the job's state to tell a running step from an interrupted one. */
export function buildToolJob(call: ToolCall, running: boolean): Job {
  let status: Job["status"] = "completed";
  if (running) status = "running";
  else if (call.status === "failed") status = "failed";

  return {
    id: call.id,
    fileName: "",
    sourceLanguage: "",
    status,
    steps: call.steps ?? [],
    pageCount: null,
    error: null,
    retryOf: null,
    createdAt: "",
    updatedAt: "",
  };
}
