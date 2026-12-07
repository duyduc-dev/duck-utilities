import type { TranslationStep } from './models'

export const TARGET_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'vi', label: 'Vietnamese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ko', label: 'Korean' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'es', label: 'Spanish' },
]

export const SOURCE_LANGUAGES = [{ code: 'auto', label: 'Detect language' }, ...TARGET_LANGUAGES]

export const MAX_FILE_BYTES = 50 * 1024 * 1024

/** Shown until the server reports its own steps. */
export const PENDING_STEPS: TranslationStep[] = [
  { id: 'download_pdf', label: 'Download PDF', status: 'waiting' },
  { id: 'extract_pdf_content', label: 'Extract content', status: 'waiting' },
  { id: 'translate_content', label: 'Translate content', status: 'waiting' },
  { id: 'rebuild_pdf', label: 'Rebuild PDF', status: 'waiting' },
  { id: 'upload_pdf', label: 'Upload PDF', status: 'waiting' },
]

export const POLL_INTERVAL_MS = 2000
