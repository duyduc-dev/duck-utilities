// The messages a web page (the Duck chat) sends to the extension and the answers it gets back.

export type ExternalAction = "ping" | "tabs" | "open" | "screenshot" | "read" | "list" | "click" | "type";

export interface ExternalRequest {
  id: string;
  action: ExternalAction;
  tabId?: number;
  /** Position in the array returned by "list", starting at 0. */
  index?: number;
  text?: string;
  /** For "open": an http(s) address of at most MAX_URL characters. */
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
  /** Visible page text, cut at READ_LIMIT characters. */
  text?: string;
  elements?: { tag: string; label: string }[];
  tabs?: (TabInfo & { active: boolean })[];
  version?: string;
}

export const READ_LIMIT = 20000;
export const MAX_URL = 2000;
