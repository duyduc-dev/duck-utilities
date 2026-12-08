/** What the file tools (Translate PDF, PDF to Word) have in common. */
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

export type StepStatus = 'waiting' | 'running' | 'completed' | 'failed'

export interface JobStep {
  id: string
  label: string
  status: StepStatus
}

export interface Job {
  id: string
  fileName: string
  sourceLanguage: string
  status: JobStatus
  steps: JobStep[]
  pageCount: number | null
  error: string | null
  retryOf: string | null
  createdAt: string
  updatedAt: string
}
