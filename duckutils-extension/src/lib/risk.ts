// Which steps stop to ask the user, by permission mode. Plain rules, not a judgment of what the page means.

export const MODES = ["manual", "auto", "full"] as const;
export type PermissionMode = (typeof MODES)[number];

/** The actions that can ask. */
export type AskingAction = "open" | "navigate" | "back" | "press" | "select" | "close" | "click" | "type" | "run";

// Words on a button that sends, deletes, pays or changes an account (English and Vietnamese).
const RISKY_LABEL =
  /\b(send|post|publish|share|repost|comment|reply|delete|remove|discard|buy|pay|purchase|order|checkout|subscribe|unsubscribe|submit|save|confirm|accept|connect|follow|unfollow|invite|apply|transfer|endorse|log ?out|sign ?out|deactivate)\b|gửi|đăng|chia sẻ|bình luận|trả lời|xóa|xoá|gỡ|mua|thanh toán|chuyển|lưu|xác nhận|chấp nhận|kết nối|theo dõi|mời|ứng tuyển/i;

// An address this long after "?" can carry page data away to another site.
const LONG_QUERY = 200;

export interface ElementFacts {
  name: string;
  /** A password, card or one-time code field. */
  secret: boolean;
  /** A button that sends a form (a search box's does not count). */
  submits: boolean;
}

/** An element with no name is unknown, so it is asked about. */
export const riskyClick = ({ name, submits }: ElementFacts) => !name || submits || RISKY_LABEL.test(name);

/** A new line can send what was typed. */
export const riskyType = ({ secret }: ElementFacts, text: string) => secret || /[\r\n]/.test(text);

const hasCredentials = (address: string) => {
  const { username, password } = new URL(address);
  return !!username || !!password;
};

export function riskyAddress(address: string) {
  const { search, hash } = new URL(address);
  return search.length + hash.length > LONG_QUERY || hasCredentials(address);
}

/** What the rules look at. What is missing counts as unknown, so it asks. */
export interface Facts {
  /** "click", "type". */
  element?: ElementFacts;
  /** "open", "navigate". */
  url?: string;
  /** "press". */
  key?: string;
  /** "press": the focus is in a search box. */
  inSearch?: boolean;
  /** "type". */
  text?: string;
}

/**
 * Whether the extension asks before the step. In "manual" the web app asks about "click", "type" and
 * "open" itself, so the extension asks about the others. "full" asks only about secret fields, addresses
 * with a user name or password, and "run".
 */
export function asks(mode: PermissionMode, action: AskingAction, facts: Facts = {}): boolean {
  if (action === "run") return true;
  const { element, url, key, inSearch, text = "" } = facts;
  switch (action) {
    case "open":
    case "navigate":
      // "open" in manual mode: the web app has asked
      if (mode === "manual") return action === "navigate";
      return url === undefined || (mode === "auto" ? riskyAddress(url) : hasCredentials(url));
    case "back":
    case "select":
    case "close":
      return mode === "manual";
    case "press":
      if (mode !== "auto") return mode === "manual";
      return (key === "Enter" || key === "Space") && !inSearch;
    case "click":
      return mode === "auto" && (!element || riskyClick(element));
    case "type":
      if (mode === "manual") return false;
      if (!element) return true;
      return mode === "auto" ? riskyType(element, text) : element.secret;
  }
}
