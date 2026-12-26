import type { MemorySettings } from "@/api/memory/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Switch } from "@duckutils/ui-kit/components/Switch";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import { useExportMemory } from "@/queries/memory/export-memory";
import { useSaveMemorySettings } from "@/queries/memory/save-settings";
import { memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";
import type { Shows } from "@/containers/SettingsDialog/models";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";

const SWITCHES = [
  { field: "searchChats", name: "search" },
  { field: "generateMemory", name: "generate" },
  { field: "includeSensitive", name: "sensitive" },
] as const;

/** The switches, and the ways into and out of what is remembered. */
export function MemoryRows({ settings, shows }: { settings: MemorySettings; shows: Shows }) {
  const { t } = useT();
  const { select } = useHashRoute();
  const openModal = useModalStore(selectOpenModal);
  const save = useSaveMemorySettings();
  const download = useExportMemory();
  const failure = save.error ?? download.error;
  const rows = ["search", "generate", "sensitive", "documents", "import", "export"] as const;

  // a search may leave none of them
  if (!rows.some((name) => shows(`settings:memory.${name}`))) return null;

  return (
    <div className="pt-4">
      <h3 className="text-title font-semibold">{t("settings:memory.title")}</h3>
      {failure ? (
        <p role="alert" className="pt-2 text-destructive">
          {messageText(memoryError(failure), t)}
        </p>
      ) : null}
      <div className="divide-y">
        {SWITCHES.map(({ field, name }) =>
          shows(`settings:memory.${name}`) ? (
            <SettingRow
              key={field}
              label={t(`settings:memory.${name}`)}
              hint={t(`settings:memory.${name}Hint`)}
            >
              <Switch
                aria-label={t(`settings:memory.${name}`)}
                checked={settings[field]}
                disabled={save.isPending}
                onCheckedChange={(checked) => save.mutate({ ...settings, [field]: checked })}
              />
            </SettingRow>
          ) : null,
        )}
        {shows("settings:memory.documents") ? (
          <SettingRow
            label={t("settings:memory.documents")}
            hint={t("settings:memory.documentsHint")}
          >
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void select("settings", "memory", "documents")}
            >
              {t("common:actions.open")}
            </Button>
          </SettingRow>
        ) : null}
        {shows("settings:memory.import") ? (
          <SettingRow label={t("settings:memory.import")} hint={t("settings:memory.importHint")}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openModal(ModalId.IMPORT_MEMORY, {})}
            >
              {t("settings:memory.importAction")}
            </Button>
          </SettingRow>
        ) : null}
        {shows("settings:memory.export") ? (
          <SettingRow label={t("settings:memory.export")} hint={t("settings:memory.exportHint")}>
            <Button
              variant="secondary"
              size="sm"
              disabled={download.isPending}
              onClick={() => download.mutate()}
            >
              {t("settings:memory.exportAction")}
            </Button>
          </SettingRow>
        ) : null}
      </div>
    </div>
  );
}
