import type { Job, JobStep } from "@/api/jobs/models";
import type { Translate } from "@/i18n/models";
import { isActive } from "@/utilities/jobs";

const KNOWN_STEPS = [
  "download_pdf",
  "extract_pdf_content",
  "translate_content",
  "rebuild_pdf",
  "upload_pdf",
  "convert_to_word",
  "upload_word",
] as const;

/** A step the app knows (its id may be prefixed) is named in the reader's language, else as the server says. */
export function stepName({ id, label }: JobStep, t: Translate) {
  const known = KNOWN_STEPS.find((step) => id.endsWith(step));
  return known ? t(`jobs:steps.${known}`) : label;
}

/** The step the user is waiting for: the one running, else the next to start; -1 once the job is over. */
export function waitedStep(job: Job, steps: JobStep[]) {
  if (!isActive(job)) return -1;
  const running = steps.findIndex((step) => step.status === "running");
  return running !== -1 ? running : steps.findIndex((step) => step.status === "waiting");
}
