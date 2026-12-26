export interface UsageCounts {
  chats: number;
  messages: number;
  documents: number;
}

/** What the user made today, in the last 7 days and in the last 30, by the days of their time zone. */
export interface Usage {
  today: UsageCounts;
  week: UsageCounts;
  month: UsageCounts;
  storageBytes: number;
}

/** The two windows usage is limited over: a few hours, and a week. */
export type UsageScope = "session" | "week";

export interface UsageWindow {
  /** In tokens; null is unlimited. */
  limit: number | null;
  used: number;
  /** Both null until a first use opens the window. */
  startedAt: string | null;
  resetsAt: string | null;
  windowSeconds: number;
}

/** What a reset clears: one window, or both. */
export type ResetScope = UsageScope | "all";

/** A gift that empties one window when used. */
export interface UsageReset {
  id: string;
  scope: ResetScope;
  expiresAt: string;
}

export interface UsageLimits {
  session: UsageWindow;
  week: UsageWindow;
  resets: UsageReset[];
}

/** What a refused message says: which limit, and until when. */
export interface LimitReached {
  scope: UsageScope;
  resetsAt: string | null;
}
