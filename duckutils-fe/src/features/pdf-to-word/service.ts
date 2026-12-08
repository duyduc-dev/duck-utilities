import type { HistoryText } from '@/features/jobs/history-panel'
import type { JobStep } from '@/features/jobs/models'
import { formatPages } from '@/features/jobs/service'
import { LAYOUT_WARNING, PENDING_STEPS } from './constants'
import type { Conversion } from './models'

export const STATUS_BADGE: Record<Conversion['status'], string> = {
  queued: 'Queued',
  running: 'Converting',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

const HISTORY_STATUS: Record<Conversion['status'], string> = {
  ...STATUS_BADGE,
  completed: '✓ Completed',
  failed: '! Failed',
}

export const formatSummary = ({ pageCount }: Conversion) =>
  pageCount === null ? 'PDF → Word' : `PDF → Word · ${formatPages(pageCount)}`

export const describeInHistory = (conversion: Conversion): HistoryText => ({
  detail: formatSummary(conversion),
  status: HISTORY_STATUS[conversion.status],
})

export const stepsOf = (conversion: Conversion): JobStep[] =>
  conversion.steps.length ? conversion.steps : PENDING_STEPS

export function completedSummary({ pageCount, scannedPages }: Conversion): string {
  const done = pageCount === null ? 'Conversion finished.' : `${formatPages(pageCount)} converted.`
  const scanned = scannedPages
    ? ` ${formatPages(scannedPages)} ${scannedPages === 1 ? 'was' : 'were'} scanned and kept as text only.`
    : ''
  return `${done}${scanned} ${LAYOUT_WARNING}`
}

export const wordFileName = ({ fileName }: Conversion) => `${fileName.replace(/\.pdf$/i, '')}.docx`
