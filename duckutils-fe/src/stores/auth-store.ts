import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface TokenPair {
  accessToken: string
  refreshToken: string
}

interface AuthState {
  tokens: TokenPair | null
  setTokens: (tokens: TokenPair) => void
  clear: () => void
}

const STORAGE_KEY = 'duckutils-auth'

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      tokens: null,
      setTokens: ({ accessToken, refreshToken }) => set({ tokens: { accessToken, refreshToken } }),
      clear: () => set({ tokens: null }),
    }),
    { name: STORAGE_KEY },
  ),
)

// Refresh tokens rotate, so a tab must pick up the pair another tab just stored.
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) void useAuthStore.persist.rehydrate()
})
