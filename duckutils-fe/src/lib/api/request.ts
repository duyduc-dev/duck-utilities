import { ApiError } from './api-error'

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080/api'

export interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
}

interface Envelope<T> {
  status: string
  message: string
  data?: T
}

/** One HTTP call that unwraps the envelope. Knows nothing about sessions. */
export async function request<T>(
  path: string,
  { method = 'GET', body }: RequestOptions = {},
  accessToken?: string,
): Promise<T> {
  const headers = new Headers()
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)

  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, '', 'Cannot reach the server. Try again.')
  }

  const envelope = (await response.json().catch(() => null)) as Envelope<T> | null
  if (!response.ok) {
    throw new ApiError(
      response.status,
      envelope?.status ?? '',
      envelope?.message ?? 'Something went wrong. Try again.',
    )
  }
  return envelope?.data as T
}
