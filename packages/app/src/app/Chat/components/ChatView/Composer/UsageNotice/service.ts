import type { LimitReached, UsageLimits, UsageScope } from "@/api/usage/models";
import type { Translate } from "@/i18n/models";
import type { UsageLevel } from "@/utilities/models";
import {
  describeReset,
  formatMoment,
  levelOf,
  suggestedScopes,
  usableResets,
  windowState,
} from "@/utilities/usageLimit";
import type { Dismissed, ResetOfferData, Warning } from "./models";

const SCOPES: UsageScope[] = ["session", "week"];

/** The windows at or close to their limit; the one a message was just refused for is used up. */
export function warningsOf(
  limits: UsageLimits | undefined,
  refused: LimitReached | null,
  now: number,
) {
  return SCOPES.flatMap((scope): Warning[] => {
    if (refused?.scope === scope) {
      return [{ scope, percent: 100, level: 100, resetsAt: refused.resetsAt }];
    }
    if (!limits) return [];
    const { percent } = windowState(limits[scope], now);
    const level = levelOf(percent);
    if (percent === null || !level) return [];
    return [{ scope, percent, level, resetsAt: limits[scope].resetsAt }];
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

/** The resets to tell about, for the windows warned about. */
export function offersOf(
  limits: UsageLimits | undefined,
  warnings: Warning[],
  now: number,
  t: Translate,
): ResetOfferData[] {
  if (!limits) return [];
  const full = warnings.filter(({ level }) => level === 100).map(({ scope }) => scope);
  const warned = warnings.map(({ scope }) => scope);
  const held = usableResets(limits, now);
  // as warned about where it is: a refusal can be ahead of the last reading
  const percentOf = (scope: UsageScope) =>
    warnings.find((warning) => warning.scope === scope)?.percent ??
    windowState(limits[scope], now).percent ??
    0;

  return suggestedScopes(held, full, warned).map((scope) => {
    const resets = held.filter((reset) => reset.scope === scope);
    const used =
      scope === "all"
        ? t("chat:usage.offer.usedBoth", {
            session: percentOf("session"),
            week: percentOf("week"),
          })
        : t("chat:usage.offer.used", { percent: percentOf(scope) });
    const effect = describeReset(limits, scope, now, full, t);
    return { scope, used, reset: resets[0], total: resets.length, ...effect };
  });
}

/** A window's line: how full it is, and when it starts again. */
export function titleOf(
  { scope, percent, level, resetsAt }: Warning,
  count: number,
  t: Translate,
  language: string,
) {
  let title: string;
  if (level < 100) title = t(`chat:usage.${scope}`, { percent });
  // with one window there is no need to say which
  else if (count === 1) title = t("chat:usage.reached");
  else title = t(`chat:usage.${scope}Reached`);
  if (!resetsAt) return title;
  return `${title} · ${t("chat:usage.resets", { time: formatMoment(resetsAt, language) })}`;
}

export const highestOf = (warnings: Warning[]): UsageLevel =>
  warnings.reduce<UsageLevel>((highest, { level }) => (level > highest ? level : highest), 75);

/** The windows no reset on offer would free. */
export const uncoveredBy = (warnings: Warning[], offers: ResetOfferData[]) =>
  warnings.filter(
    (warning) =>
      !offers.some(
        (offer) => !offer.useless && (offer.scope === "all" || offer.scope === warning.scope),
      ),
  );
