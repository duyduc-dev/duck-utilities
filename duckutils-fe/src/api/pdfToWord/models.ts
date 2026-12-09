import type { Job } from "@/api/jobs/models";

export interface Conversion extends Job {
  /** Pages that had no text layer and were read with OCR. */
  scannedPages: number | null;
}
