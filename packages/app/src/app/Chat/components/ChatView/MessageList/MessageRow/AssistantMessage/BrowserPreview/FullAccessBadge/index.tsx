import { WarningIcon } from "@phosphor-icons/react";
import { useBrowserMode } from "@/hooks/useBrowserMode";
import { useT } from "@/i18n";
import { BrowserMode } from "@/lib/browser/models";
import { cn } from "@duckutils/ui-kit/lib/utils";

interface FullAccessBadgeProps {
  className?: string;
}

/** A small amber mark while Full access is on; nothing otherwise. */
export function FullAccessBadge({ className }: FullAccessBadgeProps) {
  const { t } = useT();
  const isFull = useBrowserMode((state) => state.mode === BrowserMode.Full);

  if (!isFull) return null;

  return (
    <span
      role="status"
      aria-label={t("chat:browser.mode.badgeLabel")}
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 text-xs font-medium text-amber-700 dark:text-amber-300",
        className,
      )}
    >
      <WarningIcon aria-hidden weight="fill" className="size-3" />
      {t("chat:browser.mode.badge")}
    </span>
  );
}
