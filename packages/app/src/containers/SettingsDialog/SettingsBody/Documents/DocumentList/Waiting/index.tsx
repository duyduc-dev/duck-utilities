import { MemoryChanges } from "@/containers/MemoryChanges";
import { useT } from "@/i18n";
import { useSuggestions } from "@/queries/memory/suggestions";
import { LoadError } from "@/containers/SettingsDialog/SettingsBody/MemorySection/LoadError";

/** The changes the assistant made wait for a yes. */
export function Waiting() {
  const { t } = useT();
  const suggestions = useSuggestions();

  if (suggestions.isError && !suggestions.data) {
    return <LoadError error={suggestions.error} onRetry={() => void suggestions.refetch()} />;
  }
  if (!suggestions.data?.length) return null;

  return (
    <div>
      <h3 className="border-b px-2 pt-4 pb-2 font-semibold">{t("settings:memory.waiting")}</h3>
      <div className="px-2 py-2">
        <MemoryChanges scope="waiting" changes={suggestions.data} />
      </div>
    </div>
  );
}
