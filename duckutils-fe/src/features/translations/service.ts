import { LANGUAGES } from '@/features/jobs/constants'
import type { HistoryText } from '@/features/jobs/history-panel'
import type { JobStep } from '@/features/jobs/models'
import { formatPages } from '@/features/jobs/service'
import type { StepPages } from '@/features/jobs/step-list'
import { PENDING_STEPS } from './constants'
import type { Translation } from './models'

const languageName = (code: string) =>
  code === 'auto' ? 'Auto' : (LANGUAGES.find((item) => item.code === code)?.label ?? code)

export const formatRoute = ({ sourceLanguage, targetLanguage }: Translation) =>
  `${languageName(sourceLanguage)} → ${languageName(targetLanguage)}`

export const pageCountOf = (translation: Translation) =>
  translation.pageCount ?? translation.progress?.total ?? null

function historyStatus({ status, progress }: Translation): string {
  if (status === 'completed') return '✓ Completed'
  if (status === 'failed') return '! Failed'
  if (status === 'cancelled') return 'Cancelled'
  if (status === 'queued') return 'Queued'
  return progress ? `Translating ${progress.completed}/${progress.total}` : 'Translating'
}

export function describeInHistory(translation: Translation): HistoryText {
  const pages = pageCountOf(translation)
  const route = formatRoute(translation)
  return {
    detail: pages === null ? route : `${route} · ${formatPages(pages)}`,
    status: historyStatus(translation),
  }
}

export const STATUS_BADGE: Record<Translation['status'], string> = {
  queued: 'Queued',
  running: 'Translating',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

export const stepsOf = (translation: Translation): JobStep[] =>
  translation.steps.length ? translation.steps : PENDING_STEPS

/** Page progress belongs to the translate step: found by id (may be prefixed), else the third. */
export function stepPagesOf(translation: Translation): StepPages | undefined {
  const { progress } = translation
  if (!progress) return undefined
  const byId = stepsOf(translation).findIndex((step) => step.id.endsWith('translate_content'))
  return { stepIndex: byId === -1 ? 2 : byId, completed: progress.completed, total: progress.total }
}

export function completedSummary(translation: Translation): string {
  const pages = pageCountOf(translation)
  const failed = translation.progress?.failed ?? 0
  const done = pages === null ? 'Translation finished.' : `${formatPages(pages - failed)} translated.`
  const missed = failed ? ` ${formatPages(failed)} could not be translated.` : ''
  return `${done}${missed} Check names, numbers and terms before you share it.`
}

export const translatedFileName = ({ fileName, targetLanguage }: Translation) =>
  `${fileName.replace(/\.pdf$/i, '')}.${targetLanguage}.pdf`
