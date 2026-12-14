import type { UsageReset } from "@/api/usage/models";
import { Button } from "@/components/Button";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/containers/ModalRoot/useModalStore";
import { useT } from "@/i18n";
import { useApplyReset } from "@/queries/usage/apply-reset";
import { formatMoment } from "@/utilities/usageLimit";

export function LimitResets({ resets }: { resets: UsageReset[] }) {
  const { t, language } = useT();
  const openModal = useModalStore(selectOpenModal);
  const { mutateAsync } = useApplyReset();

  function handleUse(reset: UsageReset) {
    openModal(ModalId.CONFIRM, {
      title: t(`settings:limits.useTitle.${reset.scope}`),
      description: t("settings:limits.useBody"),
      confirmLabel: t("settings:limits.use"),
      onConfirm: async () => {
        await mutateAsync(reset.id);
      },
    });
  }

  return (
    <div className="py-4">
      <h3 className="text-title font-semibold">{t("settings:limits.resets")}</h3>
      {resets.length === 0 ? (
        <p className="text-muted-foreground">{t("settings:limits.noResets")}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {resets.map((reset) => (
            <li key={reset.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{t(`settings:limits.scope.${reset.scope}`)}</p>
                <p className="text-muted-foreground">
                  {t("settings:limits.expires", {
                    time: formatMoment(reset.expiresAt, language),
                  })}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => handleUse(reset)}>
                {t("settings:limits.use")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
