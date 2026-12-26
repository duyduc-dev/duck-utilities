import { CheckCircleIcon, XIcon } from "@phosphor-icons/react";
import type { ResetScope } from "@/api/usage/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

interface ResetDoneProps {
  scope: ResetScope;
  onDismiss: () => void;
}

/** Said after a reset is used from here. */
export function ResetDone({ scope, onDismiss }: ResetDoneProps) {
  const { t } = useT();

  return (
    <div className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-xs">
      <CheckCircleIcon aria-hidden className="size-4 shrink-0 text-primary" />
      <p className="flex-1">{t(`chat:usage.offer.${scope}.done`)}</p>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t("common:actions.close")}
        onClick={onDismiss}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
