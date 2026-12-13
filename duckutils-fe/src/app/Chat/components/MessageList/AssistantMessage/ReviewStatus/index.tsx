import { SealCheckIcon, SpinnerIcon } from "@phosphor-icons/react";
import { useT } from "@/i18n";

interface ReviewStatusProps {
  /** The answer on screen is being checked and may still change. */
  reviewing: boolean;
  /** The check changed it. */
  adjusted: boolean;
}

/** Under the answer, so a change to text already read does not go unnoticed. */
export function ReviewStatus({ reviewing, adjusted }: ReviewStatusProps) {
  const { t } = useT();
  if (!reviewing && !adjusted) return null;

  return (
    <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
      {reviewing ? (
        <SpinnerIcon aria-hidden className="size-3.5 animate-spin" />
      ) : (
        <SealCheckIcon aria-hidden className="size-3.5" />
      )}
      {reviewing ? t("chat:review.running") : t("chat:review.adjusted")}
    </p>
  );
}
