import type { ToolCall } from "@/api/chat/models";
import type { Job } from "@/api/jobs/models";
import { TOOL_LABELS } from "./constants";

const MAX_ROLE_LENGTH = 40;

const textOf = (value: unknown) => (typeof value === "string" ? value : "");

function baseLabelOf(call: ToolCall, running: boolean): string {
  const labels = TOOL_LABELS[call.tool] ?? {
    running: `Using ${call.tool}`,
    done: `Used ${call.tool}`,
  };
  return running ? labels.running : labels.done;
}

/** The label of one step; a specialist is named by its role, when the call says one. */
export function labelOf(call: ToolCall, running: boolean): string {
  const label = baseLabelOf(call, running);
  const role = call.tool === "ask_expert" ? call.args.role : undefined;
  if (typeof role !== "string" || !role.trim()) return label;
  const name = role.trim();
  return `${label}: ${name.length > MAX_ROLE_LENGTH ? `${name.slice(0, MAX_ROLE_LENGTH)}…` : name}`;
}

/** One line for the calls running at once: each kind of tool once, with how many. */
function runningSummary(running: ToolCall[]): string {
  if (running.length === 1) return labelOf(running[0], true);
  const counts = new Map<string, number>();
  for (const call of running) {
    const label = baseLabelOf(call, true);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => (count > 1 ? `${label} (${count})` : label)).join(" · ");
}

export function detailOf(call: ToolCall): string {
  // a review says what it did; its arguments are the answer itself
  if (call.tool === "review_answer") return call.result ?? "";
  // the subagents name their arguments their own way
  if (call.tool === "ask_expert") return textOf(call.args.question);
  if (call.tool === "ask_illustrator") return textOf(call.args.subject);
  const { expression, file_name: fileName, timezone, query, url, prompt, title } = call.args;
  const value = [expression, fileName, timezone, query, url, prompt, title].find(
    (item) => typeof item === "string",
  );
  return textOf(value);
}

/** "Thinking" while nothing has come yet; once text is written the line sums up what was done. */
export function buildSummary(calls: ToolCall[], active: boolean, hasContent: boolean): string {
  const running = active ? calls.filter((call) => call.status === "running") : [];
  if (running.length > 0) return runningSummary(running);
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
