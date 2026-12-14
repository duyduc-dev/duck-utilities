import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/containers/ModalRoot/useModalStore";
import { useT } from "@/i18n";
import { useApplyReset } from "@/queries/usage/apply-reset";
import { useUsageLimits } from "@/queries/usage/limits";
import { describeReset, usableResets } from "@/utilities/usageLimit";
import type { UsageReset } from "@/api/usage/models";

/** Asks before a reset is used; the dialog says what went wrong. `onUsed` runs once it has worked. */
export function useConfirmReset() {
  const { t } = useT();
  const openModal = useModalStore(selectOpenModal);
  const { mutateAsync } = useApplyReset();
  const { data: limits } = useUsageLimits();

  return (reset: UsageReset, onUsed?: () => void) => {
    const effect = limits && describeReset(limits, reset.scope, Date.now(), [], t);
    const held = usableResets(limits, Date.now()).filter((item) => item.scope === reset.scope);
    openModal(ModalId.CONFIRM, {
      title: t(`settings:limits.useTitle.${reset.scope}`),
      description: [
        effect?.clears,
        effect?.warning,
        t("settings:limits.useBody"),
        t("settings:limits.left", { left: Math.max(0, held.length - 1) }),
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: t("settings:limits.use"),
      onConfirm: async () => {
        await mutateAsync(reset.id);
        onUsed?.();
      },
    });
  };
}
