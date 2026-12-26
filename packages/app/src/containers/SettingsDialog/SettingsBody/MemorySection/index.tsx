import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { useMemorySettings } from "@/queries/memory/settings";
import type { Shows } from "@/containers/SettingsDialog/models";
import { Instructions } from "./Instructions";
import { LoadError } from "./LoadError";
import { MemoryRows } from "./MemoryRows";

export function MemorySection({ shows }: { shows: Shows }) {
  const { t } = useT();
  const settings = useMemorySettings();

  if (settings.isPending) {
    return <Skeleton className="my-4 h-40 w-full" aria-label={t("settings:loading")} />;
  }
  // a later fetch that fails leaves what is shown, and what is being typed, alone
  if (!settings.data) {
    return <LoadError error={settings.error} onRetry={() => void settings.refetch()} />;
  }

  // one block: the lines between settings are drawn by the rows of "Memory" only
  return (
    <div>
      {shows("settings:memory.instructions") ? <Instructions settings={settings.data} /> : null}
      <MemoryRows settings={settings.data} shows={shows} />
    </div>
  );
}
