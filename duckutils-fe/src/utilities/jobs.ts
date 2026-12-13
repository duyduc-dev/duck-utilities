import type { Translate, TextKey } from "@/i18n";
import { ApiError } from "@/lib/http";
import type { Job, JobStep, StepPages, StepState } from "@/api/jobs/models";

export const isActive = (job: Job) => job.status === "queued" || job.status === "running";

/** Why a chosen file cannot be uploaded, or an empty string if it can. */
export function fileProblem(file: File): TextKey | "" {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return "errors:file.notPdf";
  if (file.size === 0) return "errors:file.empty";
  if (file.size > MAX_FILE_BYTES) return "errors:file.over50";
  return "";
}

export function uploadMessage(error: Error): string {
  if (error instanceof ApiError && error.httpStatus === 413) return "errors:file.tooLarge";
  return error.message;
}

export const formatPages = (count: number, t: Translate) => t("jobs:pages", { count });

export function formatDay(iso: string, t: Translate, language: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return t("common:date.today");
  if (date.toDateString() === yesterday.toDateString()) return t("common:date.yesterday");
  return date.toLocaleDateString(language, { day: "numeric", month: "short", year: "numeric" });
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The server's steps, or the expected ones until it reports its own. */
export const stepsOf = (job: Job, pending: JobStep[]) => (job.steps.length ? job.steps : pending);

export function describeStep(
  step: JobStep,
  job: Job,
  pages: StepPages | undefined,
  t: Translate,
): StepState {
  // A step left "running" on a finished job was interrupted, not still working.
  const interrupted = step.status === "running" && !isActive(job);
  const failed = step.status === "failed" || (interrupted && job.status === "failed");
  const running = step.status === "running" && !interrupted;
  const done = step.status === "completed";

  let note = t("jobs:step.waiting");
  if (done) note = t("jobs:step.done");
  else if (failed) note = t("jobs:step.failed");
  else if (interrupted) note = t("jobs:step.stopped");
  else if (running) note = t("jobs:step.inProgress");
  if (running && pages)
    note = t("jobs:step.pages", { completed: pages.completed, total: pages.total });

  return { done, running, failed, note };
}

/** `?id=` of the selected job. The router reads a numeric id from the URL as a number. */
export const validateJobSearch = ({ id }: Record<string, unknown>): { id?: string } =>
  typeof id === "string" || typeof id === "number" ? { id: String(id) } : {};

/** The languages a document can be in; each is named by `jobs:language.<code>`. */
export const LANGUAGE_CODES = ["en", "vi", "ja", "zh", "ko", "fr", "de", "es"] as const;

export const languageName = (code: string, t: Translate) => {
  const known = LANGUAGE_CODES.find((item) => item === code);
  return known ? t(`jobs:language.${known}`) : code;
};

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const POLL_INTERVAL_MS = 2000;
