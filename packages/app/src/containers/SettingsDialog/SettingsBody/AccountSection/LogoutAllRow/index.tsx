import { logout } from "@/api/auth";
import { Button } from "@duckutils/ui-kit/components/Button";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import { useLogoutAll } from "@/queries/auth/logout-all";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";

export function LogoutAllRow() {
  const { t } = useT();
  const openModal = useModalStore(selectOpenModal);
  const { mutateAsync } = useLogoutAll();
  const { drop } = useHashRoute();

  async function handleConfirm() {
    await mutateAsync();
    // the next sign-in must not come back to this dialog
    await drop();
    await logout();
  }

  function handleClick() {
    openModal(ModalId.CONFIRM, {
      title: t("settings:account.logoutAllTitle"),
      description: t("settings:account.logoutAllBody"),
      confirmLabel: t("settings:account.logoutAllConfirm"),
      destructive: true,
      onConfirm: handleConfirm,
    });
  }

  return (
    <SettingRow label={t("settings:account.logoutAll")} hint={t("settings:account.logoutAllHint")}>
      <Button variant="destructive" size="sm" onClick={handleClick}>
        {t("settings:account.logoutAllConfirm")}
      </Button>
    </SettingRow>
  );
}
