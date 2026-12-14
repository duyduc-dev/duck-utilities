import type { HistoryText } from "@/containers/HistoryPanel";
import { formatPages } from "@/utilities/jobs";
import type { Translate } from "@/i18n/models";
import type { Conversion } from "@/api/pdfToWord/models";

export const statusBadge = ({ status }: Conversion, t: Translate) =>
  status === "running" ? t("jobs:conversion.running") : t(`jobs:status.${status}`);

function historyStatus(conversion: Conversion, t: Translate): string {
  if (conversion.status === "completed") return `✓ ${t("jobs:status.completed")}`;
  if (conversion.status === "failed") return `! ${t("jobs:status.failed")}`;
  return statusBadge(conversion, t);
}

export const formatSummary = ({ pageCount }: Conversion, t: Translate) =>
  pageCount === null ? "PDF → Word" : `PDF → Word · ${formatPages(pageCount, t)}`;

export const describeInHistory = (conversion: Conversion, t: Translate): HistoryText => ({
  detail: formatSummary(conversion, t),
  status: historyStatus(conversion, t),
});

export function completedSummary({ pageCount, scannedPages }: Conversion, t: Translate): string {
  const done =
    pageCount === null
      ? t("jobs:conversion.finished")
      : t("jobs:conversion.converted", { pages: formatPages(pageCount, t) });
  const scanned = scannedPages ? ` ${t("jobs:conversion.scanned", { count: scannedPages })}` : "";
  return `${done}${scanned} ${t("jobs:conversion.layoutWarning")}`;
}
