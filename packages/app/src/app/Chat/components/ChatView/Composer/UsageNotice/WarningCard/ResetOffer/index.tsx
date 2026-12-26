import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { formatMoment } from "@/utilities/usageLimit";
import type { ResetOfferData } from "@/app/Chat/components/ChatView/Composer/UsageNotice/models";

interface ResetOfferProps {
  offer: ResetOfferData;
  /** Signed in as the user: the reset is theirs to use. */
  impersonating: boolean;
  onUse: (offer: ResetOfferData) => void;
  onShow: () => void;
}

/** The reset that empties a full or nearly full window, with what using it does. */
export function ResetOffer({ offer, impersonating, onUse, onShow }: ResetOfferProps) {
  const { t, language } = useT();
  const { scope, used, reset, total, clears, warning, useless } = offer;

  function handleUse() {
    onUse(offer);
  }

  return (
    <div
      data-reset={scope}
      className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-background px-3 py-2"
    >
      <div className="min-w-48 flex-1">
        <p className="font-semibold">{t(`chat:usage.offer.${scope}.title`)}</p>
        <p className="text-foreground/75">
          {used} {clears} {useless ? null : `${t(`chat:usage.offer.${scope}.next`)} `}
          {t("chat:usage.offer.expires", { time: formatMoment(reset.expiresAt, language) })}{" "}
          {total > 1 ? t("chat:usage.offer.total", { total }) : null}
          {impersonating ? t("chat:usage.offer.userOnly") : null}
        </p>
        {warning ? <p className="font-medium">{warning}</p> : null}
      </div>
      {impersonating || useless ? null : (
        <div className="ml-auto flex items-center gap-1">
          <Button variant="link" size="sm" onClick={onShow}>
            {t("chat:usage.offer.show")}
          </Button>
          <Button size="sm" onClick={handleUse}>
            {t("chat:usage.offer.use")}
          </Button>
        </div>
      )}
    </div>
  );
}
