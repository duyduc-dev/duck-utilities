import { XIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { LEVEL_TINT } from "@/utilities/usageLimit";
import type {
  ResetOfferData,
  Warning,
} from "@/app/Chat/components/ChatView/Composer/UsageNotice/models";
import {
  highestOf,
  titleOf,
  uncoveredBy,
} from "@/app/Chat/components/ChatView/Composer/UsageNotice/service";
import { ResetOffer } from "./ResetOffer";

interface WarningCardProps {
  warnings: Warning[];
  offers: ResetOfferData[];
  /** A message was just refused: said at once, and not to be dismissed. */
  refused: boolean;
  impersonating: boolean;
  onUse: (offer: ResetOfferData) => void;
  onShowReset: () => void;
  onViewUsage: () => void;
  onDismiss: () => void;
}

/** The windows at or close to their limit, with the resets that free them. */
export function WarningCard({
  warnings,
  offers,
  refused,
  impersonating,
  onUse,
  onShowReset,
  onViewUsage,
  onDismiss,
}: WarningCardProps) {
  const { t, language } = useT();
  const uncovered = uncoveredBy(warnings, offers);
  // the card takes the colour of the fuller window
  const highest = highestOf(warnings);

  return (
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
            {titleOf(warning, warnings.length, t, language)}
          </p>
        ))}
        {/* a reset that covers every window warned about leaves nothing to ask an admin for */}
        {uncovered.length > 0 ? (
          <p className="text-foreground/75">
            {t(
              uncovered.some((warning) => warning.level === 100)
                ? "chat:usage.wait"
                : "chat:usage.contact",
            )}
          </p>
        ) : null}
      </div>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="secondary" size="sm" onClick={onViewUsage}>
          {t("chat:usage.view")}
        </Button>
        {refused ? null : (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("chat:usage.dismiss")}
            onClick={onDismiss}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </div>
      {offers.map((offer) => (
        <ResetOffer
          key={offer.scope}
          offer={offer}
          impersonating={impersonating}
          onUse={onUse}
          onShow={onShowReset}
        />
      ))}
    </div>
  );
}
