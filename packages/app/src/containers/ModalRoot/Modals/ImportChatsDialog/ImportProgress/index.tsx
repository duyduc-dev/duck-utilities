import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { FileList } from "../FileList";
import type { FileResult, ImportCounts } from "../models";

interface ImportProgressProps {
  progress: ImportCounts;
  results: FileResult[];
  isStopping: boolean;
  onStop: () => void;
}

/** While the chats go in: how far it is, how each file does, and a way to stop. */
export function ImportProgress({ progress, results, isStopping, onStop }: ImportProgressProps) {
  const { t } = useT();

  return (
    <div className="flex flex-col gap-3 p-5 pt-0">
      <p role="status">
        {t("chat:import.importing", { done: progress.done, total: progress.total })}
      </p>
      <progress value={progress.done} max={progress.total} className="w-full accent-primary" />
      <FileList results={results} />
      <p className="text-muted-foreground">{t("chat:import.keepOpen")}</p>
      <Button variant="outline" disabled={isStopping} onClick={onStop}>
        {isStopping ? t("chat:import.stopping") : t("chat:import.stop")}
      </Button>
    </div>
  );
}
