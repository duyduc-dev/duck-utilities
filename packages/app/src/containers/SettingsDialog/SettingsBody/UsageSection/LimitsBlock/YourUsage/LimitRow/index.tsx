import type { UsageWindow } from "@/api/usage/models";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { WindowState } from "@/utilities/models";
import { formatMoment, LEVEL_BAR, levelOf } from "@/utilities/usageLimit";

interface LimitRowProps {
  label: string;
  window: UsageWindow;
  state: WindowState;
  /** Which wording its end takes: a time of day, or a day and time. */
  resetsKey: "settings:limits.resetsAt" | "settings:limits.resetsOn";
  /** How far into the window it is now. */
  caption: string;
}

/** One window: how much of its limit is used, against how much of its time has passed. */
export function LimitRow({ label, window, state, resetsKey, caption }: LimitRowProps) {
  const { t, language } = useT();
  const { active, used, percent, elapsed } = state;
  const passed = (elapsed / window.windowSeconds) * 100;
  const level = levelOf(percent);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-muted-foreground">
          {active && window.resetsAt
            ? t(resetsKey, { time: formatMoment(window.resetsAt, language) })
            : t("settings:limits.idle")}
        </p>
      </div>
      {percent === null ? (
        <p className="mt-1">
          {t("settings:limits.noLimit", { tokens: used.toLocaleString(language) })}
        </p>
      ) : (
        <>
          <div className="mt-1.5 flex items-center gap-3">
            <div
              role="progressbar"
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="relative h-2 flex-1 rounded-full bg-muted"
            >
              <div
                className={cn("h-full rounded-full", level ? LEVEL_BAR[level] : "bg-primary")}
                style={{ width: `${percent}%` }}
              />
              {active ? (
                <span
                  aria-hidden
                  data-testid="now-marker"
                  className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground/60"
                  style={{ left: `${passed}%` }}
                />
              ) : null}
            </div>
            <span className="w-20 text-right font-medium">
              {t("settings:limits.used", { percent })}
            </span>
          </div>
          {active ? <p className="mt-1 text-muted-foreground">{caption}</p> : null}
        </>
      )}
    </div>
  );
}
