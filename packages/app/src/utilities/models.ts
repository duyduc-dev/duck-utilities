import type { ChatSummary } from "@/api/chat/models";
import type { ResetScope, UsageReset } from "@/api/usage/models";

/** The day heading a chat is listed under. */
export type ChatGroup =
  "common:date.today" | "common:date.yesterday" | "common:date.previousWeek" | "common:date.older";

export interface ChatSection {
  label: ChatGroup;
  chats: ChatSummary[];
}

/** Resets alike: one kind, expiring in the same minute. */
export interface ResetGroup {
  key: string;
  scope: ResetScope;
  /** The soonest of them. */
  expiresAt: string;
  /** The one to expire first leads. */
  resets: UsageReset[];
}

export interface TimeLeft {
  /** Such as "in 7 days". */
  text: string;
  /** Under a day. */
  soon: boolean;
}

/** The ways a date is written on screen. */
export type DatePattern =
  "time" | "day" | "date" | "weekdayDay" | "weekdayDate" | "full" | "numeric" | "numericTime";

export interface WindowState {
  /** Opened by a use and not yet over. */
  active: boolean;
  used: number;
  /** Null without a limit. */
  percent: number | null;
  /** Seconds of the window gone by. */
  elapsed: number;
}

/** A share of a limit at which its use is pointed out. */
export type UsageLevel = 100 | 90 | 75;

/** The languages a document can be in. */
export type LanguageCode = "en" | "vi" | "ja" | "zh" | "ko" | "fr" | "de" | "es";
