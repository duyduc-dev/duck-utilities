import { createJobApi } from '@/features/jobs/api'
import type { Translation } from './models'
import { translatedFileName } from './service'

export const translationApi = createJobApi<Translation>({
  key: 'translations',
  root: '/v1/translate-pdf',
  fallbackName: translatedFileName,
})
