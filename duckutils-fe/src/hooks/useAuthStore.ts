import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { TokenPair } from "@/api/auth/models";

/** An admin signed in as another user: the admin's own tokens wait here until the admin leaves. */
export interface Impersonation {
  adminTokens: TokenPair;
  email: string;
  name: string;
}

interface AuthState {
  tokens: TokenPair | null;
  impersonation: Impersonation | null;
  setTokens: (tokens: TokenPair) => void;
  startImpersonation: (accessToken: string, who: { email: string; name: string }) => void;
  endImpersonation: () => void;
  clear: () => void;
}

const STORAGE_KEY = "duckutils-auth";

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      tokens: null,
      impersonation: null,
      setTokens: ({ accessToken, refreshToken }) => set({ tokens: { accessToken, refreshToken } }),
      startImpersonation: (accessToken, who) => {
        const { tokens } = get();
        if (!tokens) return;
        // the access token of an impersonation has no refresh token
        set({ impersonation: { adminTokens: tokens, ...who }, tokens: { accessToken, refreshToken: "" } });
      },
      endImpersonation: () => {
        const { impersonation } = get();
        set({ tokens: impersonation?.adminTokens ?? null, impersonation: null });
      },
      clear: () => set({ tokens: null, impersonation: null }),
    }),
    { name: STORAGE_KEY },
  ),
);

// Refresh tokens rotate, so a tab must pick up the pair another tab just stored.
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY) void useAuthStore.persist.rehydrate();
});
