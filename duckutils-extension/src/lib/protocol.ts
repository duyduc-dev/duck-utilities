// The messages a web page (the Duck chat) sends to the extension and the answers it gets back.

export type ExternalAction = "ping" | "tabs" | "open" | "screenshot" | "read" | "list" | "click" | "type"
  | "find" | "navigate" | "back" | "wait" | "scroll" | "press" | "attach" | "detach"
  | "hover" | "select" | "switch" | "close" | "run" | "confirm" | "dismiss" | "group_tabs" | "ungroup_tabs";

export interface ExternalRequest {
  id: string;
  action: ExternalAction;
  tabId?: number;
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
  /** The user's "Auto" permission mode: only risky steps ask. Set by the web app, never by the model. */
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
  error?: string;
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

export interface PendingScript {
  title: string;
  url: string;
  code: string;
  /** The heading, when it is not code that is asked about. */
  question?: string;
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
