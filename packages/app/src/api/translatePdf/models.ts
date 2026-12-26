import type { Job } from "@/api/jobs/models";

/** Pages of the translate step. */
interface TranslationProgress {
  total: number;
  completed: number;
  failed: number;
}

export interface Translation extends Job {
  targetLanguage: string;
  progress: TranslationProgress | null;
}
