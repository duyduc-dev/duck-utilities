import type { Job } from '@/features/jobs/models'

/** Pages of the translate step. */
export interface TranslationProgress {
  total: number
  completed: number
  failed: number
}

export interface Translation extends Job {
  targetLanguage: string
  progress: TranslationProgress | null
}
