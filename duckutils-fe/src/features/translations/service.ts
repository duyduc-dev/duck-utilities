import { MAX_FILE_BYTES, PENDING_STEPS, TARGET_LANGUAGES } from './constants'
import type { Translation, TranslationStep } from './models'

export const isActive = (translation: Translation) =>
  translation.status === 'queued' || translation.status === 'running'

/** Why a chosen file cannot be uploaded, or an empty string if it can. */
export function fileProblem(file: File): string {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!isPdf) return 'Choose a PDF file.'
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_FILE_BYTES) return 'This file is larger than 50 MB.'
  return ''
}

const languageName = (code: string) =>
  code === 'auto' ? 'Auto' : (TARGET_LANGUAGES.find((item) => item.code === code)?.label ?? code)

export const formatRoute = ({ sourceLanguage, targetLanguage }: Translation) =>
  `${languageName(sourceLanguage)} → ${languageName(targetLanguage)}`

export const formatPages = (count: number) => (count === 1 ? '1 page' : `${count} pages`)

export const pageCountOf = (translation: Translation) =>
  translation.pageCount ?? translation.progress?.total ?? null

export function formatDay(iso: string): string {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function historyStatus({ status, progress }: Translation): string {
  if (status === 'completed') return '✓ Completed'
  if (status === 'failed') return '! Failed'
  if (status === 'cancelled') return 'Cancelled'
  if (status === 'queued') return 'Queued'
  return progress ? `Translating ${progress.completed}/${progress.total}` : 'Translating'
}

export const STATUS_BADGE: Record<Translation['status'], string> = {
  queued: 'Queued',
  running: 'Translating',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

export const stepsOf = (translation: Translation): TranslationStep[] =>
  translation.steps.length ? translation.steps : PENDING_STEPS

/** Step ids may carry a prefix; the translate step is also the third one. */
export function isTranslateStep(steps: TranslationStep[], index: number): boolean {
  const byId = steps.findIndex((step) => step.id.endsWith('translate_content'))
  return index === (byId === -1 ? 2 : byId)
}

export const translatedFileName = ({ fileName, targetLanguage }: Translation) =>
  `${fileName.replace(/\.pdf$/i, '')}.${targetLanguage}.pdf`

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
