import { createJobApi } from '@/features/jobs/api'
import type { Conversion } from './models'
import { wordFileName } from './service'

export const conversionApi = createJobApi<Conversion>({
  key: 'pdf-to-word',
  root: '/v1/pdf-to-word',
  fallbackName: wordFileName,
})
