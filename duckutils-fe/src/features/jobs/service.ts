import { MAX_FILE_BYTES } from './constants'
import type { Job } from './models'

export const isActive = (job: Job) => job.status === 'queued' || job.status === 'running'

/** Why a chosen file cannot be uploaded, or an empty string if it can. */
export function fileProblem(file: File): string {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!isPdf) return 'Choose a PDF file.'
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_FILE_BYTES) return 'This file is larger than 50 MB.'
  return ''
}

export const formatPages = (count: number) => (count === 1 ? '1 page' : `${count} pages`)

export function formatDay(iso: string): string {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** `?id=` of the selected job. The router reads a numeric id from the URL as a number. */
export const validateJobSearch = ({ id }: Record<string, unknown>): { id?: string } =>
  typeof id === 'string' || typeof id === 'number' ? { id: String(id) } : {}
