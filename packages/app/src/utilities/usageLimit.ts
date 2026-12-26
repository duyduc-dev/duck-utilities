import { dateLocale, formatDate } from "@/utilities/date";
import dayjs from "@/lib/dayjs";
import type {
  LimitReached,
  ResetScope,
  UsageLimits,
  UsageReset,
  UsageScope,
  UsageWindow,
} from "@/api/usage/models";
import type { ResetGroup, TimeLeft, UsageLevel, WindowState } from "@/utilities/models";
import { ApiError } from "@/lib/http";
import type { Translate } from "@/i18n/models";

/** The shares of a limit at which its use is pointed out, highest first. */
const USAGE_LEVELS: UsageLevel[] = [100, 90, 75];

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

const OTHER_SCOPE: Record<UsageScope, UsageScope> = { session: "week", week: "session" };
export const WINDOW_SCOPES: UsageScope[] = ["session", "week"];
export const RESET_SCOPES: ResetScope[] = ["session", "week", "all"];
/** The order resets are listed in. */
const LISTED_SCOPES: ResetScope[] = ["all", "week", "session"];

const MINUTE_MS = 60_000;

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
  const today = dayjs(iso).isSame(dayjs(), "day");
  const time = formatDate(iso, "time", language);
  return today ? time : `${formatDate(iso, "weekdayDay", language)}, ${time}`;
}

/** How far a window is, in use and in time. One that has ended counts as not started. */
export function windowState(window: UsageWindow, now: number): WindowState {
  const { limit, used, startedAt, resetsAt, windowSeconds } = window;
  const active = !!startedAt && !!resetsAt && dayjs(resetsAt).valueOf() > now;
  const elapsed = active
    ? Math.min(Math.max((now - dayjs(startedAt).valueOf()) / 1000, 0), windowSeconds)
    : 0;
  let percent: number | null = null;
  if (limit !== null) {
    // 100 is kept for a limit that is really used up
    if (!active) percent = 0;
    else percent = used >= limit ? 100 : Math.min(99, Math.round((used / limit) * 100));
  }
  return { active, used: active ? used : 0, percent, elapsed };
}

/** The level a window's use has reached; null below the first one and without a limit. */
export const levelOf = (percent: number | null): UsageLevel | null =>
  USAGE_LEVELS.find((level) => percent !== null && percent >= level) ?? null;

/** By kind, all first, then by expiry. */
export function groupResets(resets: UsageReset[]): ResetGroup[] {
  const sorted = [...resets].sort(
    (a, b) =>
      LISTED_SCOPES.indexOf(a.scope) - LISTED_SCOPES.indexOf(b.scope) ||
      dayjs(a.expiresAt).valueOf() - dayjs(b.expiresAt).valueOf(),
  );
  const groups = new Map<string, ResetGroup>();
  for (const reset of sorted) {
    const { scope, expiresAt } = reset;
    const key = `${scope}|${Math.floor(dayjs(expiresAt).valueOf() / MINUTE_MS)}`;
    const group = groups.get(key);
    if (group) group.resets.push(reset);
    else groups.set(key, { key, scope, expiresAt, resets: [reset] });
  }
  return [...groups.values()];
}

export function timeLeft(iso: string, now: number, language: string): TimeLeft {
  const date = dayjs(iso);
  return {
    text: date.locale(dateLocale(language)).from(now),
    soon: date.diff(now, "hour", true) < 24,
  };
}

/** The resets that can still be used, by scope, each scope's soonest to expire first. */
export function usableResets(limits: UsageLimits | undefined, now: number): UsageReset[] {
  return RESET_SCOPES.flatMap((scope) =>
    (limits?.resets ?? [])
      .filter((reset) => reset.scope === scope && dayjs(reset.expiresAt).valueOf() > now)
      .sort((a, b) => dayjs(a.expiresAt).valueOf() - dayjs(b.expiresAt).valueOf()),
  );
}

/**
 * The kinds of reset to put forward: those of the used up windows, or of the windows warned about while
 * none is. A reset for both is put forward only where the single ones are not enough, or both are used up.
 */
export function suggestedScopes(
  resets: UsageReset[],
  full: UsageScope[],
  warned: UsageScope[],
): ResetScope[] {
  const holds = (scope: ResetScope) => resets.some((reset) => reset.scope === scope);
  const needed = full.length > 0 ? full : warned;
  const singles = needed.filter(holds);
  const short = singles.length < needed.length;
  const wantsAll = full.length === 2 || singles.length === 0 || (full.length > 0 && short);
  if (needed.length > 0 && holds("all") && wantsAll) return ["all"];
  if (singles.length > 0 || full.length === 0) return singles;
  // nothing frees them: what they hold is still told about, as no way out
  return WINDOW_SCOPES.filter(holds);
}

/**
 * What using a reset does. `full` are the windows known to be used up; a reset of one window leaves the
 * other as it is, and chatting stays refused while that one is used up.
 */
export function describeReset(
  limits: UsageLimits,
  scope: ResetScope,
  now: number,
  full: UsageScope[],
  t: Translate,
) {
  if (scope === "all") {
    return { clears: t("settings:limits.clears.all"), warning: "", useless: false };
  }

  const other = OTHER_SCOPE[scope];
  const { percent } = windowState(limits[other], now);
  const clears =
    percent === null
      ? t(`settings:limits.clearsOnly.${scope}`)
      : t(`settings:limits.clears.${scope}`, { percent });
  if (percent !== 100 && !full.includes(other)) return { clears, warning: "", useless: false };

  const held = usableResets(limits, now);
  // with a reset for the other window too, the two free them
  if (held.some((reset) => reset.scope === other)) {
    return { clears, warning: t(`settings:limits.useBoth.${scope}`), useless: false };
  }
  const warning = held.some((reset) => reset.scope === "all")
    ? t(`settings:limits.useAll.${scope}`)
    : t(`settings:limits.stillBlocked.${scope}`);
  return { clears, warning, useless: true };
}
