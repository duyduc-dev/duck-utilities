// What a request carries, checked.

import { MAX_URL } from "../lib/protocol.ts";
import type { ExternalRequest } from "../lib/protocol.ts";
import type { PermissionMode } from "../lib/risk.ts";
import * as groups from "./groups.ts";
import { defaultTab } from "./tabs.ts";

export function checkUrl(url: unknown): asserts url is string {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) throw new Error("Only http(s) pages can be opened");
  if (url.length > MAX_URL) throw new Error(`The url is longer than ${MAX_URL} characters`);
}

// Only the allowed origins and the paired desktop app get this far, so the mode is the app's word. Older ones send "auto" only.
export const modeOf = (request: ExternalRequest): PermissionMode => request.mode ?? (request.auto === true ? "auto" : "manual");

export function needIndex(request: ExternalRequest) {
  if (!Number.isInteger(request.index) || request.index! < 0) throw new Error("index must be a number from 0");
  return request.index!;
}

// Which tabs "group_tabs" and "ungroup_tabs" are about.
export async function needTabIds(request: ExternalRequest, senderTabId: number | undefined) {
  const given: unknown = request.tabIds ?? (request.tabId === undefined ? undefined : [request.tabId]);
  if (given === undefined) {
    const tab = await defaultTab(senderTabId);
    if (!tab) throw new Error("No web page tab is open");
    return [tab.id!];
  }
  if (!Array.isArray(given) || !given.length || !given.every((id) => Number.isInteger(id) && id >= 0)) {
    throw new Error("tabIds must be a list of tab ids");
  }
  return given as number[];
}

export function needTitle(value: unknown = "DuckAI") {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > groups.MAX_GROUP_TITLE) throw new Error(`title must be 1 to ${groups.MAX_GROUP_TITLE} characters`);
  return title;
}

export function needSeconds(value: unknown, max: number) {
  if (typeof value !== "number" || !(value >= 1 && value <= max)) throw new Error(`seconds must be from 1 to ${max}`);
  return value;
}

export function needText(request: ExternalRequest) {
  if (typeof request.text !== "string" || !request.text.trim()) throw new Error("text is required");
  return request.text;
}
