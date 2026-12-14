import type { LimitReached, UsageWindow } from "@/api/usage/models";
import { ApiError } from "@/lib/http";

/** The refusal of a message for a used-up limit; null for any other failure. */
export function limitReached(error: unknown): LimitReached | null {
  if (!(error instanceof ApiError) || error.httpStatus !== 429) return null;
  // told apart from the other 429s by what it carries
  const data = error.data as Partial<LimitReached> | undefined;
  if (data?.scope !== "session" && data?.scope !== "week") return null;
  return { scope: data.scope, resetsAt: data.resetsAt ?? null };
}

/** A moment as the user reads it: the time alone when it is today. */
export function formatMoment(iso: string, language: string) {
  const date = new Date(iso);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(language, {
    ...(today ? {} : { weekday: "short", day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
  });
}

export interface WindowState {
  /** Opened by a use and not yet over. */
  active: boolean;
  used: number;
  /** Null without a limit. */
  percent: number | null;
  /** Seconds of the window gone by. */
  elapsed: number;
}

/** How far a window is, in use and in time. One that has ended counts as not started. */
export function windowState(window: UsageWindow, now: number): WindowState {
  const { limit, used, startedAt, resetsAt, windowSeconds } = window;
  const active = !!startedAt && !!resetsAt && Date.parse(resetsAt) > now;
  const elapsed = active
    ? Math.min(Math.max((now - Date.parse(startedAt)) / 1000, 0), windowSeconds)
    : 0;
  let percent: number | null = null;
  if (limit !== null) {
    // 100 is kept for a limit that is really used up
    if (!active) percent = 0;
    else percent = used >= limit ? 100 : Math.min(99, Math.round((used / limit) * 100));
  }
  return { active, used: active ? used : 0, percent, elapsed };
}

/** The shares of a limit at which its use is pointed out, highest first. */
const USAGE_LEVELS = [100, 90, 75] as const;
export type UsageLevel = (typeof USAGE_LEVELS)[number];

/** The level a window's use has reached; null below the first one and without a limit. */
export const levelOf = (percent: number | null): UsageLevel | null =>
  USAGE_LEVELS.find((level) => percent !== null && percent >= level) ?? null;

/** Yellow, orange, red: the same for a bar and for the notice, which also say it in words. */
export const LEVEL_BAR: Record<UsageLevel, string> = {
  75: "bg-yellow-500",
  90: "bg-orange-500",
  100: "bg-destructive",
};

export const LEVEL_TINT: Record<UsageLevel, string> = {
  75: "border-yellow-500/60 bg-yellow-500/10",
  90: "border-orange-500/60 bg-orange-500/10",
  100: "border-destructive/60 bg-destructive/10",
};
