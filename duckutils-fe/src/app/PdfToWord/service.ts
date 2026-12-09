import type { HistoryText } from "@/containers/HistoryPanel";
import { formatPages } from "@/utilities/jobs";
import { LAYOUT_WARNING } from "@/app/PdfToWord/constants";
import type { Conversion } from "@/api/pdfToWord/models";

export const STATUS_BADGE: Record<Conversion["status"], string> = {
  queued: "Queued",
  running: "Converting",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

const HISTORY_STATUS: Record<Conversion["status"], string> = {
  ...STATUS_BADGE,
  completed: "✓ Completed",
  failed: "! Failed",
};

export const formatSummary = ({ pageCount }: Conversion) =>
  pageCount === null ? "PDF → Word" : `PDF → Word · ${formatPages(pageCount)}`;

export const describeInHistory = (conversion: Conversion): HistoryText => ({
  detail: formatSummary(conversion),
  status: HISTORY_STATUS[conversion.status],
});

export function completedSummary({ pageCount, scannedPages }: Conversion): string {
  const done = pageCount === null ? "Conversion finished." : `${formatPages(pageCount)} converted.`;
  const scanned = scannedPages
    ? ` ${formatPages(scannedPages)} ${scannedPages === 1 ? "was" : "were"} scanned and kept as text only.`
    : "";
  return `${done}${scanned} ${LAYOUT_WARNING}`;
}
