// The messages a web page (the Duck chat) sends to the extension and the answers it gets back.

import type { Ask } from "./ask.ts";
import type { PermissionMode } from "./risk.ts";

export type ExternalAction = "ping" | "tabs" | "open" | "screenshot" | "read" | "list" | "click" | "type"
  | "find" | "navigate" | "back" | "wait" | "scroll" | "press" | "attach" | "detach"
  | "hover" | "select" | "switch" | "close" | "run" | "confirm" | "dismiss" | "group_tabs" | "ungroup_tabs" | "bar";

export interface ExternalRequest {
  id: string;
  action: ExternalAction;
  tabId?: number;
  /** The web app's id of the run (one reply), 1 to 100 characters. A new one ends a "Take over". */
  runId?: string;
  /** "bar": what the bar on the page says. "idle" takes back what was said. */
  state?: "working" | "needs_you" | "idle";
  /** "click", "type", "select", "press", "navigate": the AI's sentence about its intent, shown when the user is asked. Cut at 160 characters. */
  why?: string;
  /** The web app can ask in the chat: without it, a question for a tab the user is not on may open a window. */
  chatAsk?: boolean;
  /** The id of an `approval` the user said yes to in the chat, on the same request sent again. */
  approval?: string;
  /** "bar": a short text for it, at most 120 characters. */
  label?: string;
  /** "group_tabs", "ungroup_tabs": which tabs; without it `tabId`, else the default tab. */
  tabIds?: number[];
  /** "group_tabs": the group's name, 1 to 50 characters; "DuckAI" without it. */
  title?: string;
  /** "open": the conversation, 1 to 100 characters. A tab opened for it on the same address is brought forward again. */
  reuseKey?: string;
  /** Position in the array returned by "list", starting at 0. */
  index?: number;
  /** "type": what to type; "find": the label to look for; "scroll": up, down, top or bottom; "press": a key name; "select": the option; "run": JavaScript of at most MAX_SCRIPT characters; "confirm": the text about to be typed into `index`, or without `index` what is asked. */
  text?: string;
  /** The user's permission mode. Set by the web app, never by the model. Without it, `auto` decides. */
  mode?: PermissionMode;
  /** Older form of `mode`: true is "auto", else "manual". */
  auto?: boolean;
  /** For the actions that change the page: bring the tab to the front first, so the user sees it. */
  front?: boolean;
  /** "open": do not switch the user to the tab. */
  background?: boolean;
  /** "screenshot": a small JPEG with DuckAI's overlay in it, for the web app's live view. Without it, a PNG without the overlay. */
  preview?: boolean;
  /** "wait": 1 to MAX_WAIT_SECONDS; "attach": 1 to MAX_HOLD_SECONDS. */
  seconds?: number;
  /** For "open" and "navigate": an http(s) address of at most MAX_URL characters. */
  url?: string;
}

export interface TabInfo {
  id: number;
  title: string;
  url: string;
  /** Only in "open" and "tabs", and only when the tab has one. */
  favIconUrl?: string;
}

export interface ExternalResult {
  id: string;
  ok: boolean;
  /** A text, or the code "user_took_over" or "paused_timeout", which then come with `message`. */
  error?: string;
  message?: string;
  /** With "needs_approval": what to ask in the chat. */
  approval?: { id: string; ask: Ask; until: number };
  tab?: TabInfo;
  /** data:image/png;base64,... ; with `preview`, data:image/jpeg;base64,... */
  image?: string;
  /** "read": visible page text, cut at READ_LIMIT characters. "wait", "scroll", "press", "attach", "detach": what happened. */
  text?: string;
  /** "list", "find". `visible` is false only for a text field that is there but cannot be seen. */
  elements?: { tag: string; label: string; visible: boolean; inViewport: boolean; editable: boolean }[];
  /** "tabs": `groupId` is -1 and `groupTitle` null for a tab in no group (null also for an unnamed group). */
  tabs?: (TabInfo & { active: boolean; windowId: number; groupId: number; groupTitle: string | null })[];
  /** "group_tabs": the group the tabs are now in. */
  groupId?: number;
  groupTitle?: string;
  /** "group_tabs", "ungroup_tabs": the tabs that were changed, and the ones left alone. */
  tabIds?: number[];
  skipped?: { tabId: number; reason: string }[];
  version?: string;
}

export const READ_LIMIT = 20000;
export const MAX_SCRIPT = 5000;
export const APPROVAL_GET = "duckai-approval-get";
export const APPROVAL_DECIDE = "duckai-approval-decide";
/** With `held`: stops the countdown of the window, or lets it go on. */
export const APPROVAL_HOLD = "duckai-approval-hold";

export interface PendingScript {
  title: string;
  url: string;
  code: string;
  /** What is asked, when it is not code. */
  ask?: Ask;
  /** When it is denied by itself, in ms since 1970. */
  until: number;
}
export const MAX_URL = 2000;
// The web app gives up on a request after 30 s, so "wait" stays below that.
export const MAX_WAIT_SECONDS = 25;
export const MAX_HOLD_SECONDS = 300;
export const DEFAULT_HOLD_SECONDS = 30;

/** The long-lived connection for the live preview: chrome.runtime.connect(id, { name: PREVIEW_PORT }). */
export const PREVIEW_PORT = "duck-preview";

/** Page to extension. The first message, without `type`, says which tab (the default tab without `tabId`). */
export type PreviewMessage = { type?: undefined; tabId?: number } | { type: "ping" } | { type: "stop" };

/** Extension to page. After an "error" the extension disconnects. */
export type PreviewEvent =
  | { type: "frame"; tabId: number; mime: "image/jpeg"; data: string; w: number; h: number; ts: number }
  | { type: "error"; message: string };
