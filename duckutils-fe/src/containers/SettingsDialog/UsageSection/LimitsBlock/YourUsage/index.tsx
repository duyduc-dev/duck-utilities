import type { UsageLimits } from "@/api/usage/models";
import { useT } from "@/i18n";
import { useNow } from "@/hooks/useNow";
import { formatMoment } from "@/utilities/usageLimit";
import { LimitRow } from "./LimitRow";
import { RefreshUsage } from "./RefreshUsage";
import { windowState } from "./service";

const MINUTE_MS = 60_000;

interface YourUsageProps {
  limits: UsageLimits;
  /** When the limits were read. */
  updatedAt: number;
}

export function YourUsage({ limits, updatedAt }: YourUsageProps) {
  const { t, language } = useT();
  const now = useNow(MINUTE_MS / 2);
  const session = windowState(limits.session, now);
  const week = windowState(limits.week, now);

  let summary: string;
  if (week.percent === null) {
    summary = t("settings:limits.summaryUnlimited", { tokens: week.used.toLocaleString(language) });
  } else if (week.active && limits.week.resetsAt) {
    summary = t("settings:limits.summary", {
      percent: week.percent,
      time: formatMoment(limits.week.resetsAt, language),
    });
  } else {
    summary = t("settings:limits.summaryIdle");
  }

  const minutes = Math.floor(session.elapsed / 60);
  const day = 86_400;
  const days = Math.round(limits.week.windowSeconds / day);

  return (
    <div className="py-4">
      <div className="flex flex-wrap items-center gap-x-2">
        <h3 className="text-title font-semibold">{t("settings:limits.yourUsage")}</h3>
        <RefreshUsage updatedAt={updatedAt} />
      </div>
      <p className="text-muted-foreground">{summary}</p>
      <LimitRow
        label={t("settings:limits.session")}
        window={limits.session}
        state={session}
        resetsKey="settings:limits.resetsAt"
        caption={t("settings:limits.nowHours", {
          hours: Math.floor(minutes / 60),
          minutes: minutes % 60,
          total: Math.round(limits.session.windowSeconds / 3600),
        })}
      />
      <LimitRow
        label={t("settings:limits.week")}
        window={limits.week}
        state={week}
        resetsKey="settings:limits.resetsOn"
        caption={t("settings:limits.nowDay", {
          day: Math.min(Math.floor(week.elapsed / day) + 1, days),
          days,
        })}
      />
    </div>
  );
}
