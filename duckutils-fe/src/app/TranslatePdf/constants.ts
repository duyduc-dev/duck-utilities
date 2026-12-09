import { LANGUAGES } from "@/utilities/jobs";
import type { JobStep } from "@/api/jobs/models";

export const SOURCE_LANGUAGES = [{ code: "auto", label: "Detect language" }, ...LANGUAGES];

/** Shown until the server reports its own steps. */
export const PENDING_STEPS: JobStep[] = [
  { id: "download_pdf", label: "Download PDF", status: "waiting" },
  { id: "extract_pdf_content", label: "Extract content", status: "waiting" },
  { id: "translate_content", label: "Translate content", status: "waiting" },
  { id: "rebuild_pdf", label: "Rebuild PDF", status: "waiting" },
  { id: "upload_pdf", label: "Upload PDF", status: "waiting" },
];
