export type TranslationStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

export type StepStatus = 'waiting' | 'running' | 'completed' | 'failed'

export interface TranslationStep {
  id: string
  label: string
  status: StepStatus
}

/** Pages of the translate step. */
export interface TranslationProgress {
  total: number
  completed: number
  failed: number
}

export interface Translation {
  id: string
  fileName: string
  sourceLanguage: string
  targetLanguage: string
  status: TranslationStatus
  steps: TranslationStep[]
  progress: TranslationProgress | null
  pageCount: number | null
  error: string | null
  retryOf: string | null
  createdAt: string
  updatedAt: string
}

export interface NewTranslation {
  file: File
  sourceLanguage: string
  targetLanguage: string
}
