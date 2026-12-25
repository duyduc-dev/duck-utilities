// The messages a web page (the Duck chat) sends to the extension and the answers it gets back.

export type ExternalAction = "ping" | "tabs" | "open" | "screenshot" | "read" | "list" | "click" | "type"
  | "find" | "navigate" | "back" | "wait" | "scroll" | "press" | "attach" | "detach"
  | "hover" | "select" | "switch" | "close" | "run" | "confirm" | "dismiss";

export interface ExternalRequest {
  id: string;
  action: ExternalAction;
  tabId?: number;
  /** Position in the array returned by "list", starting at 0. */
  index?: number;
  /** "type": what to type; "find": the label to look for; "scroll": up, down, top or bottom; "press": a key name; "select": the option; "run": JavaScript of at most MAX_SCRIPT characters; "confirm": the text about to be typed into `index`, or without `index` what is asked. */
  text?: string;
  /** The user's "Auto" permission mode: only risky steps ask. Set by the web app, never by the model. */
  auto?: boolean;
  /** "wait": 1 to MAX_WAIT_SECONDS; "attach": 1 to MAX_HOLD_SECONDS. */
  seconds?: number;
  /** For "open" and "navigate": an http(s) address of at most MAX_URL characters. */
  url?: string;
}

export interface TabInfo {
  id: number;
  title: string;
  url: string;
}

export interface ExternalResult {
  id: string;
  ok: boolean;
  error?: string;
  tab?: TabInfo;
  /** data:image/png;base64,... */
  image?: string;
  /** "read": visible page text, cut at READ_LIMIT characters. "wait", "scroll", "press", "attach", "detach": what happened. */
  text?: string;
  elements?: { tag: string; label: string }[];
  tabs?: (TabInfo & { active: boolean })[];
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
