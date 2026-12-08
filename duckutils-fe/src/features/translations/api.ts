import { apiDownload, apiFetch } from '@/lib/api/client'
import type { NewTranslation, Translation } from './models'
import { saveBlob, translatedFileName } from './service'

const ROOT = '/v1/translate-pdf'
const itemPath = (id: string) => `${ROOT}/${encodeURIComponent(id)}`

export const fetchTranslations = () => apiFetch<Translation[]>(ROOT)

export const fetchTranslation = (id: string) => apiFetch<Translation>(itemPath(id))

export function createTranslation({ file, sourceLanguage, targetLanguage }: NewTranslation) {
  const body = new FormData()
  body.set('file', file)
  body.set('sourceLanguage', sourceLanguage)
  body.set('targetLanguage', targetLanguage)
  return apiFetch<Translation>(ROOT, { method: 'POST', data: body })
}

export const cancelTranslation = (id: string) =>
  apiFetch<Translation>(`${itemPath(id)}/cancel`, { method: 'POST' })

export const retryTranslation = (id: string) =>
  apiFetch<Translation>(`${itemPath(id)}/retry`, { method: 'POST' })

export async function downloadTranslation(translation: Translation): Promise<void> {
  const { blob, fileName } = await apiDownload(`${itemPath(translation.id)}/download`)
  saveBlob(blob, fileName ?? translatedFileName(translation))
}
