import type { ResetScope, UsageLimits } from "@/api/usage/models";
import type { Translate } from "@/i18n/models";
import { windowState } from "@/utilities/usageLimit";

/** How much is used of what a reset of this kind clears; nothing to say without a limit. */
export function usageNow(limits: UsageLimits, scope: ResetScope, now: number, t: Translate) {
  if (scope === "all") {
    const session = windowState(limits.session, now).percent;
    const week = windowState(limits.week, now).percent;
    return session === null || week === null ? "" : t("settings:limits.nowBoth", { session, week });
  }
  const { percent } = windowState(limits[scope], now);
  return percent === null ? "" : t("settings:limits.now", { percent });
}
