import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import type { Shows } from "@/containers/SettingsDialog/models";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";

export function DataSection({ shows }: { shows: Shows }) {
  const { t } = useT();
  const openModal = useModalStore(selectOpenModal);
  const { close } = useHashRoute();

  // the import takes the place of the settings: one dialog at a time
  function handleImport() {
    openModal(ModalId.IMPORT_CHATS, {});
    close();
  }

  return shows("settings:data.import") ? (
    <SettingRow label={t("settings:data.import")} hint={t("settings:data.importHint")}>
      <Button variant="outline" size="sm" onClick={handleImport}>
        <DownloadSimpleIcon aria-hidden />
        {t("settings:data.importAction")}
      </Button>
    </SettingRow>
  ) : null;
}
