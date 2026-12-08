import { LANGUAGES } from '@/features/jobs/constants'
import type { JobStep } from '@/features/jobs/models'

/** The agent reads scanned pages as English when the language is `auto`. */
export const SCAN_LANGUAGES = [{ code: 'auto', label: 'Automatic (read as English)' }, ...LANGUAGES]

/** Shown until the server reports its own steps. */
export const PENDING_STEPS: JobStep[] = [
  { id: 'download_pdf', label: 'Download PDF', status: 'waiting' },
  { id: 'convert_to_word', label: 'Convert to Word', status: 'waiting' },
  { id: 'upload_word', label: 'Upload Word file', status: 'waiting' },
]

export const LAYOUT_WARNING =
  'The layout is approximate, so check the result: two-column pages, charts and formulas differ most.'
