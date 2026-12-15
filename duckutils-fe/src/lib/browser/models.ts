export type BrowserAction = "ping" | "tabs" | "screenshot" | "read" | "list" | "click" | "type" | "open";

/** What the page sends to the extension; also what the stream's `browser_request` event carries. */
export interface BrowserRequest {
  id: string;
  action: BrowserAction;
  tabId?: number;
  /** Position in the list of elements, from 0. */
  index?: number;
  text?: string;
  /** The address to open, for "open". */
  url?: string;
}

export interface BrowserTab {
  id: number;
  title: string;
  url: string;
}

/** The extension's answer. It is always one: a failure comes as `ok: false`. */
export interface BrowserResult {
  id: string;
  ok: boolean;
  error?: string;
  tab?: BrowserTab;
  /** data:image/png;base64,... */
  image?: string;
  text?: string;
  elements?: { tag: string; label: string }[];
  tabs?: (BrowserTab & { active: boolean })[];
  version?: string;
}

/** What the user is asked to allow before the extension clicks or types. */
export interface BrowserApproval {
  /** The id of the request. */
  id: string;
  chatId: string;
  /** The reply that asked. */
  messageId: string;
  action: "click" | "type" | "open";
  /** The number of the element as the assistant says it, from 1; 0 for "open". */
  number: number;
  text?: string;
  /** The address "open" goes to. */
  url?: string;
  /** Title of the page; empty when it is not known. */
  title: string;
}

/** "gone": the run ended while the card was open, so there is nobody to answer. */
export type BrowserDecision = "allow" | "deny" | "gone";
