import { ApiError } from "@/lib/http";
import type { Job, JobStep, StepPages, StepState } from "@/api/jobs/models";

export const isActive = (job: Job) => job.status === "queued" || job.status === "running";

/** Why a chosen file cannot be uploaded, or an empty string if it can. */
export function fileProblem(file: File): string {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return "Choose a PDF file.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_FILE_BYTES) return "This file is larger than 50 MB.";
  return "";
}

export function uploadMessage(error: Error): string {
  if (error instanceof ApiError && error.httpStatus === 413) return "This file is too large.";
  return error.message;
}

export const formatPages = (count: number) => (count === 1 ? "1 page" : `${count} pages`);

export function formatDay(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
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

export function describeStep(step: JobStep, job: Job, pages: StepPages | undefined): StepState {
  // A step left "running" on a finished job was interrupted, not still working.
  const interrupted = step.status === "running" && !isActive(job);
  const failed = step.status === "failed" || (interrupted && job.status === "failed");
  const running = step.status === "running" && !interrupted;
  const done = step.status === "completed";

  let note = "Waiting";
  if (done) note = "Done";
  else if (failed) note = "Failed";
  else if (interrupted) note = "Stopped";
  else if (running) note = "In progress";
  if (running && pages) note = `${pages.completed} of ${pages.total} pages`;

  return { done, running, failed, note };
}

/** `?id=` of the selected job. The router reads a numeric id from the URL as a number. */
export const validateJobSearch = ({ id }: Record<string, unknown>): { id?: string } =>
  typeof id === "string" || typeof id === "number" ? { id: String(id) } : {};

export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "vi", label: "Vietnamese" },
  { code: "ja", label: "Japanese" },
  { code: "zh", label: "Chinese" },
  { code: "ko", label: "Korean" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "es", label: "Spanish" },
];

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const POLL_INTERVAL_MS = 2000;
