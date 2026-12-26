import { useState, type ReactNode } from "react";
import { ArrowsClockwiseIcon, CalendarDotsIcon, ClockIcon } from "@phosphor-icons/react";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { ResetGroup } from "@/utilities/models";
import { formatMoment, timeLeft } from "@/utilities/usageLimit";

const ICONS = { session: ClockIcon, week: CalendarDotsIcon, all: ArrowsClockwiseIcon };

interface ResetGroupCardProps {
  group: ResetGroup;
  /** Said after what it clears. */
  detail?: string;
  warning?: string;
  /** What can be done with them, on the right. */
  children: ReactNode;
}

/** Resets alike in one row: what they clear, how many there are and until when. */
export function ResetGroupCard({ group, detail, warning, children }: ResetGroupCardProps) {
  const { t, language } = useT();
  const [now] = useState(() => Date.now());
  const { scope, expiresAt, resets } = group;
  const Icon = ICONS[scope];
  const left = timeLeft(expiresAt, now, language);

  return (
    <li
      // the reset tour points here
      data-tour={`reset-${resets[0].id}`}
      data-reset-group={scope}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-card px-3 py-2.5"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="min-w-40 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{t(`settings:limits.scope.${scope}`)}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 font-medium tabular-nums">
            {t("settings:limits.available", { total: resets.length })}
          </span>
        </p>
        <p className="text-muted-foreground">
          {t(`settings:limits.what.${scope}`)} {detail}
        </p>
        {warning ? <p className="font-medium">{warning}</p> : null}
        <p
          data-soon={left.soon || undefined}
          className={cn(
            "text-muted-foreground",
            left.soon && "font-medium text-amber-700 dark:text-amber-400",
          )}
        >
          {t("settings:limits.expires", { time: formatMoment(expiresAt, language) })} · {left.text}
        </p>
      </div>
      <div className="ml-auto flex items-center gap-1">{children}</div>
    </li>
  );
}
