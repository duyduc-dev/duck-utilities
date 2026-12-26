import type { JobStep } from "@/api/jobs/models";

/** Shown until the server reports its own steps; `StepList` names them by id. */
export const PENDING_STEPS: JobStep[] = [
  { id: "download_pdf", label: "", status: "waiting" },
  { id: "extract_pdf_content", label: "", status: "waiting" },
  { id: "translate_content", label: "", status: "waiting" },
  { id: "rebuild_pdf", label: "", status: "waiting" },
  { id: "upload_pdf", label: "", status: "waiting" },
];
