import type { JobStep } from "@/api/jobs/models";

/** Shown until the server reports its own steps; `StepList` names them by id. */
export const PENDING_STEPS: JobStep[] = [
  { id: "download_pdf", label: "", status: "waiting" },
  { id: "convert_to_word", label: "", status: "waiting" },
  { id: "upload_word", label: "", status: "waiting" },
];
