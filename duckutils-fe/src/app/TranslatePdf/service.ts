import type { HistoryText } from "@/containers/HistoryPanel";
import type { StepPages } from "@/api/jobs/models";
import { formatPages, languageName, stepsOf } from "@/utilities/jobs";
import type { Translate } from "@/i18n/models";
import { PENDING_STEPS } from "@/app/TranslatePdf/constants";
import type { Translation } from "@/api/translatePdf/models";

const routeEnd = (code: string, t: Translate) =>
  code === "auto" ? t("jobs:translation.auto") : languageName(code, t);

export const formatRoute = ({ sourceLanguage, targetLanguage }: Translation, t: Translate) =>
  `${routeEnd(sourceLanguage, t)} → ${routeEnd(targetLanguage, t)}`;

const pageCountOf = (translation: Translation) =>
  translation.pageCount ?? translation.progress?.total ?? null;

function historyStatus({ status, progress }: Translation, t: Translate): string {
  if (status === "completed") return `✓ ${t("jobs:status.completed")}`;
  if (status === "failed") return `! ${t("jobs:status.failed")}`;
  if (status !== "running") return t(`jobs:status.${status}`);
  return progress
    ? t("jobs:translation.progress", { completed: progress.completed, total: progress.total })
    : t("jobs:translation.running");
}

export function describeInHistory(translation: Translation, t: Translate): HistoryText {
  const pages = pageCountOf(translation);
  const route = formatRoute(translation, t);
  return {
    detail: pages === null ? route : `${route} · ${formatPages(pages, t)}`,
    status: historyStatus(translation, t),
  };
}

export const statusBadge = ({ status }: Translation, t: Translate) =>
  status === "running" ? t("jobs:translation.running") : t(`jobs:status.${status}`);

/** Page progress belongs to the translate step: found by id (may be prefixed), else the third. */
export function stepPagesOf(translation: Translation): StepPages | undefined {
  const { progress } = translation;
  if (!progress) return undefined;
  const byId = stepsOf(translation, PENDING_STEPS).findIndex((step) =>
    step.id.endsWith("translate_content"),
  );
  return {
    stepIndex: byId === -1 ? 2 : byId,
    completed: progress.completed,
    total: progress.total,
  };
}

export function completedSummary(translation: Translation, t: Translate): string {
  const pages = pageCountOf(translation);
  const failed = translation.progress?.failed ?? 0;
  const done =
    pages === null
      ? t("jobs:translation.finished")
      : t("jobs:translation.translated", { pages: formatPages(pages - failed, t) });
  const missed = failed
    ? ` ${t("jobs:translation.missed", { pages: formatPages(failed, t) })}`
    : "";
  return `${done}${missed} ${t("jobs:translation.check")}`;
}
