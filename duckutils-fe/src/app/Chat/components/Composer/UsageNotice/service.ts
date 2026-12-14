import type { LimitReached, UsageLimits, UsageScope } from "@/api/usage/models";
import { levelOf, windowState, type UsageLevel } from "@/utilities/usageLimit";

const SCOPES: UsageScope[] = ["session", "week"];

export interface Warning {
  scope: UsageScope;
  percent: number;
  /** A warning dismissed at one level is shown again at the next. */
  level: UsageLevel;
  resetsAt: string | null;
  /** The user holds a reset for this window that they have not used. */
  hasReset: boolean;
}

/** What was dismissed, per account and window kind: up to which level, in the window ending when. */
export type Dismissed = Partial<Record<string, { resetsAt: string | null; level: number }>>;

/** The windows at or close to their limit; the one a message was just refused for is used up. */
export function warningsOf(
  limits: UsageLimits | undefined,
  refused: LimitReached | null,
  now: number,
) {
  return SCOPES.flatMap((scope): Warning[] => {
    const hasReset = !!limits?.resets.some(
      (reset) => reset.scope === scope && Date.parse(reset.expiresAt) > now,
    );
    if (refused?.scope === scope) {
      return [{ scope, percent: 100, level: 100, resetsAt: refused.resetsAt, hasReset }];
    }
    if (!limits) return [];
    const { percent } = windowState(limits[scope], now);
    const level = levelOf(percent);
    if (percent === null || !level) return [];
    return [{ scope, percent, level, resetsAt: limits[scope].resetsAt, hasReset }];
  });
}

const keyOf = (account: string, scope: UsageScope) => `${account}|${scope}`;

/** Whether anything here is new to the user: a window not dismissed, or gone past what was dismissed. */
export const isNews = (warnings: Warning[], dismissed: Dismissed, account: string) =>
  warnings.some(({ scope, level, resetsAt }) => {
    const seen = dismissed[keyOf(account, scope)];
    return !seen || seen.resetsAt !== resetsAt || level > seen.level;
  });

export const dismiss = (warnings: Warning[], dismissed: Dismissed, account: string): Dismissed => ({
  ...dismissed,
  ...Object.fromEntries(
    warnings.map(({ scope, level, resetsAt }) => [keyOf(account, scope), { resetsAt, level }]),
  ),
});
