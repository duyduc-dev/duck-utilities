import { XIcon } from "@phosphor-icons/react";
import type { LimitReached } from "@/api/usage/models";
import { Button } from "@/components/Button";
import { useHashRoute } from "@/hashRoutes/useHashRoute";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useNow } from "@/hooks/useNow";
import { useT } from "@/i18n";
import { scopeOf } from "@/lib/sync/token";
import { useUsageLimits } from "@/queries/usage/limits";
import { cn } from "@/lib/utils";
import { formatMoment, LEVEL_TINT, type UsageLevel } from "@/utilities/usageLimit";
import { dismiss, isNews, warningsOf, type Dismissed, type Warning } from "./service";

const STORAGE_KEY = "duckutils-usage-warning";

interface UsageNoticeProps {
  /** The used-up limit that refused the last message: said until the next one, not to be dismissed. */
  refused: LimitReached | null;
}

/** Above the box: a limit is used up or nearly so, and who can give more. */
export function UsageNotice({ refused }: UsageNoticeProps) {
  const { t, language } = useT();
  const { open } = useHashRoute();
  const limits = useUsageLimits();
  // a window that ends takes its warning with it
  const now = useNow(30_000);
  const account = useAuthStore((state) => scopeOf(state.tokens?.accessToken) ?? "");
  const [dismissed, setDismissed] = useLocalStorage<Dismissed>(STORAGE_KEY, {});

  const warnings = warningsOf(limits.data, refused, now);
  const shown = !!refused || isNews(warnings, dismissed, account);
  // the card takes the colour of the fuller window
  const highest = Math.max(...warnings.map((warning) => warning.level)) as UsageLevel;
  const reached = highest === 100;

  function titleOf({ scope, percent, level, resetsAt }: Warning) {
    let title: string;
    if (level < 100) title = t(`chat:usage.${scope}`, { percent });
    // with one window there is no need to say which
    else if (warnings.length === 1) title = t("chat:usage.reached");
    else title = t(`chat:usage.${scope}Reached`);
    if (!resetsAt) return title;
    return `${title} · ${t("chat:usage.resets", { time: formatMoment(resetsAt, language) })}`;
  }

  return (
    // there before it has anything to say, so that a screen reader announces what arrives; empty, it takes no room
    <div role="status" className="empty:-mb-2">
      {shown ? (
        <div
          role={refused ? "alert" : undefined}
          data-level={highest}
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2 text-xs",
            LEVEL_TINT[highest],
          )}
        >
          <div className="min-w-48 flex-1">
            {warnings.map((warning) => (
              <p key={warning.scope} className="font-semibold">
                {titleOf(warning)}
              </p>
            ))}
            <p className="text-foreground/75">
              {warnings.map((warning) =>
                warning.hasReset ? (
                  <span key={warning.scope}>{t(`chat:usage.${warning.scope}Reset`)} </span>
                ) : null,
              )}
              {t(reached ? "chat:usage.wait" : "chat:usage.contact")}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Button variant="secondary" size="sm" onClick={() => void open("settings", "usage")}>
              {t("chat:usage.view")}
            </Button>
            {refused ? null : (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t("chat:usage.dismiss")}
                onClick={() => setDismissed(dismiss(warnings, dismissed, account))}
              >
                <XIcon aria-hidden />
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
