import type { ToolCall } from "@/api/chat/models";
import type { Job } from "@/api/jobs/models";
import { KNOWN_TOOLS } from "./constants";
import type { Translate } from "@/i18n/models";

const MAX_ROLE_LENGTH = 40;

const textOf = (value: unknown) => (typeof value === "string" ? value : "");

function baseLabelOf(call: ToolCall, running: boolean, t: Translate): string {
  const state = running ? "running" : "done";
  const known = KNOWN_TOOLS.find((tool) => tool === call.tool);
  return known
    ? t(`chat:tools.${known}.${state}`)
    : t(`chat:tools.other.${state}`, { tool: call.tool });
}

/** The label of one step; a specialist is named by its role, when the call says one. */
export function labelOf(call: ToolCall, running: boolean, t: Translate): string {
  const label = baseLabelOf(call, running, t);
  const role = call.tool === "ask_expert" ? call.args.role : undefined;
  if (typeof role !== "string" || !role.trim()) return label;
  const name = role.trim();
  return `${label}: ${name.length > MAX_ROLE_LENGTH ? `${name.slice(0, MAX_ROLE_LENGTH)}…` : name}`;
}

/**
 * The user took the tab over, or paused DuckAI on it: the extension answers "user_took_over" or "paused", which the
 * step shows as a plain note, not as a failure. It is found in the line the result came with.
 */
export const wasTakenOver = (call: ToolCall) =>
  call.status === "failed" && /user_took_over|paused/.test(call.result ?? "");

/** One line for the calls running at once: each kind of tool once, with how many. */
function runningSummary(running: ToolCall[], t: Translate): string {
  if (running.length === 1) return labelOf(running[0], true, t);
  const counts = new Map<string, number>();
  for (const call of running) {
    const label = baseLabelOf(call, true, t);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts]
    .map(([label, count]) => (count > 1 ? `${label} (${count})` : label))
    .join(" · ");
}

export function detailOf(call: ToolCall): string {
  // a browser step names the page it works on, once the extension said which
  if (call.tool.startsWith("browser_")) return call.page?.title || call.page?.url || "";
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
export function buildSummary(
  calls: ToolCall[],
  active: boolean,
  hasContent: boolean,
  t: Translate,
): string {
  const running = active ? calls.filter((call) => call.status === "running") : [];
  if (running.length > 0) return runningSummary(running, t);
  if (active && !hasContent) return t("chat:thinking.running");
  if (calls.length === 0) return t("chat:thinking.done");
  if (calls.length === 1) return labelOf(calls[0], false, t);
  return t("chat:thinking.tools", { count: calls.length });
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
