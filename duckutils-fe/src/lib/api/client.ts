import { useAuthStore, type TokenPair } from '@/stores/auth-store'
import { ApiError } from './api-error'
import { request, type RequestOptions } from './request'

let refreshing: Promise<string> | null = null

async function rotateTokens(staleAccessToken: string): Promise<string> {
  // Another tab may have rotated the pair while this one waited for the lock.
  await useAuthStore.persist.rehydrate()
  const { tokens, setTokens, clear } = useAuthStore.getState()
  if (!tokens) throw new ApiError(401, '401000', 'Your session has ended. Sign in again.')
  if (tokens.accessToken !== staleAccessToken) return tokens.accessToken

  try {
    const next = await request<TokenPair>('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: tokens.refreshToken },
    })
    // The user may have logged out while the request was in flight.
    if (useAuthStore.getState().tokens?.refreshToken !== tokens.refreshToken) {
      throw new ApiError(401, '401000', 'Your session has ended. Sign in again.')
    }
    setTokens(next)
    return next.accessToken
  } catch (error) {
    // Only a rejected token ends the session; a network or server error does not.
    if (error instanceof ApiError && (error.httpStatus === 401 || error.httpStatus === 403)) {
      clear()
    }
    throw error
  }
}

/** One refresh at a time, shared by every caller in this tab and locked across tabs. */
function refreshAccessToken(staleAccessToken: string): Promise<string> {
  refreshing ??= (
    navigator.locks
      ? navigator.locks.request('duckutils-auth-refresh', () => rotateTokens(staleAccessToken))
      : rotateTokens(staleAccessToken)
  ).finally(() => {
    refreshing = null
  })
  return refreshing
}

/** Authenticated request: attaches the access token and retries once after a refresh. */
export async function apiFetch<T>(path: string, options?: RequestOptions): Promise<T> {
  const accessToken = useAuthStore.getState().tokens?.accessToken
  try {
    return await request<T>(path, options, accessToken)
  } catch (error) {
    // A disabled account cannot be fixed by refreshing.
    if (error instanceof ApiError && error.code === '403001') useAuthStore.getState().clear()
    if (!(error instanceof ApiError) || error.httpStatus !== 401 || !accessToken) throw error
    // A late 401 from a request sent before the last refresh needs no new refresh.
    const current = useAuthStore.getState().tokens?.accessToken
    const next =
      current && current !== accessToken ? current : await refreshAccessToken(accessToken)
    return request<T>(path, options, next)
  }
}
