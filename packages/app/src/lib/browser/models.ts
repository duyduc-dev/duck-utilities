type BrowserAction =
  | "ping"
  | "tabs"
  | "screenshot"
  | "read"
  | "list"
  | "click"
  | "type"
  | "open"
  | "find"
  | "navigate"
  | "back"
  | "wait"
  | "scroll"
  | "press"
  | "attach"
  | "detach"
  // brings a tab to the front; the user asks for it with a button
  | "switch"
  // asks the same question as the chat card, on the controlled page, and "dismiss" takes it away
  | "confirm"
  | "dismiss"
  // put tabs in a named tab group, or take them out; cosmetic, so they never need approval
  | "group_tabs"
  | "ungroup_tabs"
  // sets the bar the extension shows over the controlled page; the answer is not waited for
  | "bar";

/** What the bar over the controlled page says: DuckAI works, waits for the user, or is done. */
export enum BarState {
  Working = "working",
  NeedsYou = "needs_you",
  Idle = "idle",
}

/** How much the assistant may do in the browser without asking. */
export enum BrowserMode {
  Manual = "manual",
  Auto = "auto",
  /** Never asks, except for passwords and card fields, which the extension still asks about. */
  Full = "full",
}

/** What the page sends to the extension; also what the stream's `browser_request` event carries. */
export interface BrowserRequest {
  id: string;
  action: BrowserAction;
  tabId?: number;
  /** "group_tabs", "ungroup_tabs": which tabs; without it `tabId`, else the default tab. */
  tabIds?: number[];
  /** "group_tabs": the name of the group. */
  title?: string;
  /** Position in the list of elements, from 0. */
  index?: number;
  /** What to type; for "find" the label, for "scroll" up, down, top or bottom, for "press" the key. */
  text?: string;
  /** The address to open, for "open" and "navigate". */
  url?: string;
  /** For the actions that change the page: bring the tab to the front first, so the user sees it. */
  front?: boolean;
  /** "open": open the tab behind the one in front. The live view shows the work, so the user stays where they are. */
  background?: boolean;
  /** "open": a page opened before with the same key is used again instead of a new tab. */
  reuseKey?: string;
  /** The user's setting, never the model's: in auto mode the extension itself asks about risky steps. */
  auto?: boolean;
  /** The same setting with three values; `auto` stays for an extension that does not know it. */
  mode?: BrowserMode | `${BrowserMode}`;
  /** Why the assistant does it, in one plain sentence, from the agent. Shown on the approval card; passed on unchanged. */
  why?: string;
  /** "screenshot": the live view of the chat card, with the pointer and banner left in, as a small JPEG. Only the card asks. */
  preview?: boolean;
  /** "confirm": how long it waits for an answer on the page. "wait", "attach": how long. */
  seconds?: number;
  /**
   * The run of the agent this request belongs to, set by the agent. Passed on unchanged: the extension tells
   * a new run from the same run by it (a take-over of a tab ends with a new one).
   */
  runId?: string;
  /** "bar": what the bar shows. */
  state?: BarState;
  /** "bar": the short text of the bar for "needs_you". */
  label?: string;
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
  /** data:image/png;base64,...; for a preview screenshot, data:image/jpeg;base64,... */
  image?: string;
  text?: string;
  elements?: { tag: string; label: string }[];
  /** `groupId` is -1 and `groupTitle` null for a tab in no group (null also for an unnamed group). */
  tabs?: (BrowserTab & {
    active: boolean;
    windowId: number;
    groupId: number;
    groupTitle: string | null;
    /** The site's own icon, when the extension sends it. */
    favIconUrl?: string;
  })[];
  /** "group_tabs": the group the tabs are now in. */
  groupId?: number;
  groupTitle?: string;
  /** "group_tabs", "ungroup_tabs": the tabs that were changed, and the ones left alone. */
  tabIds?: number[];
  skipped?: { tabId: number; reason: string }[];
  version?: string;
}

/** What the user is asked to allow before the extension clicks or types. */
export interface BrowserApproval {
  /** The id of the request. */
  id: string;
  chatId: string;
  /** The reply that asked. */
  messageId: string;
  action: "click" | "type" | "open" | "navigate" | "press";
  /** The number of the element as the assistant says it, from 1; 0 where no element is meant. */
  number: number;
  /** What is typed, or the key for "press". */
  text?: string;
  /** The address "open" and "navigate" go to. */
  url?: string;
  /** Title of the page; empty when it is not known. */
  title: string;
  /** The site, such as "linkedin.com"; empty when it is not known. */
  host?: string;
  /** What the element says, such as "Send"; empty when it is not known. */
  label?: string;
  /** Why the assistant asks, as it said. */
  why?: string;
}

/** "gone": the run ended while the card was open, so there is nobody to answer. */
export type BrowserDecision = "allow" | "deny" | "gone";

/** What the card says about the page DuckAI works on. */
export interface BrowserPageInfo {
  /** The site's address without "www.", such as "linkedin.com". */
  host: string;
  /** The title of the page. */
  title: string;
  /** The site's own icon; empty when the extension did not send a usable one. */
  iconUrl: string;
}

/**
 * The compact card of a reply as it is kept in the user's browser (IndexedDB), to show it again after a
 * reload. It stays there: it is never uploaded, and never sent to the agent or the server.
 */
export interface SavedBrowserCard {
  messageId: string;
  chatId: string;
  /** When it was saved, in ms since 1970. The oldest are removed first. */
  savedAt: number;
  /** The tab it was taken from; the same one after a reload, unless the browser was restarted. */
  tabId: number;
  url: string;
  title: string;
  host: string;
  iconUrl: string;
  /** A small JPEG of the page. */
  thumbnail: string;
  /** A larger JPEG, kept for the newest card of each chat only. */
  large?: string;
}
