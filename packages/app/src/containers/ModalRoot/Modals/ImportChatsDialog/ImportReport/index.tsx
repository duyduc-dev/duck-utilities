import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { FileList } from "../FileList";
import type { FileResult, Report, Unused } from "../models";

interface ImportReportProps {
  report: Report;
  files: FileResult[];
  unused: Unused[];
  onBack: () => void;
  onClose: () => void;
}

/** How the import went. */
export function ImportReport({ report, files, unused, onBack, onClose }: ImportReportProps) {
  const { t, language } = useT();
  const { imported, skipped, failures, notSent, stoppedBy } = report;
  const rows = [
    ["chat:import.imported", imported],
    ["chat:import.skipped", skipped],
    ["chat:import.failed", failures.length],
    ["chat:import.notSent", notSent],
  ] as const;

  return (
    <>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-5">
        <dl className="grid grid-cols-[1fr_auto] gap-y-1">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt>{t(label)}</dt>
              <dd className="text-right font-medium">{value.toLocaleString(language)}</dd>
            </div>
          ))}
        </dl>
        {stoppedBy ? (
          <p role="alert" className="text-destructive">
            {messageText(stoppedBy, t)}
          </p>
        ) : null}
        {failures.length ? (
          <ul className="max-h-[30dvh] space-y-1 overflow-y-auto rounded-lg border p-2">
            {failures.map((failure) => (
              <li key={failure.id}>
                <span className="block truncate font-medium">{failure.title}</span>
                <span className="text-destructive">{messageText(failure.reason, t)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <FileList results={files} unused={unused} />
        {failures.length || notSent ? (
          <p className="text-muted-foreground">{t("chat:import.retryHint")}</p>
        ) : null}
      </div>
      <div className="flex flex-col-reverse gap-2 p-5 pt-0 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onBack}>
          {t("chat:import.back")}
        </Button>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </div>
    </>
  );
}
