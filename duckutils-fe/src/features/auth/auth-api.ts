import { apiFetch } from '@/lib/api/client'
import { request } from '@/lib/api/request'
import { useAuthStore, type TokenPair } from '@/stores/auth-store'
import type { LoginValues, RegisterValues } from './schemas'

export interface User {
  id: string
  email: string
  firstName: string | null
  lastName: string | null
  roles: string[]
}

async function startSession(path: string, body: unknown): Promise<void> {
  const tokens = await request<TokenPair>(path, { method: 'POST', data: body })
  useAuthStore.getState().setTokens(tokens)
}

export const login = (values: LoginValues) => startSession('/auth/login', values)

export const register = (values: RegisterValues) => startSession('/auth/register', values)

export const fetchCurrentUser = () => apiFetch<User>('/auth/me')

export async function logout(): Promise<void> {
  const refreshToken = useAuthStore.getState().tokens?.refreshToken
  useAuthStore.getState().clear()
  if (!refreshToken) return
  // The local session is already gone; revoking on the server is best effort.
  await request('/auth/logout', { method: 'POST', data: { refreshToken } }).catch(() => {})
}
