import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { getPlatform } from "@duckutils/platform/registry";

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

/** The state as the stores and the session handler read it. */
export type SessionState = AuthState;

const STORAGE_KEY = "duckutils-auth";

// The session is kept where the platform keeps it (local storage on the web, the keychain on the desktop).
const platformStorage: StateStorage = {
  getItem: () => getPlatform().auth.getToken(),
  setItem: (_name, value) => getPlatform().auth.setToken(value),
  removeItem: () => getPlatform().auth.clear(),
};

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
        set({
          impersonation: { adminTokens: tokens, ...who },
          tokens: { accessToken, refreshToken: "" },
        });
      },
      endImpersonation: () => {
        const { impersonation } = get();
        set({ tokens: impersonation?.adminTokens ?? null, impersonation: null });
      },
      clear: () => set({ tokens: null, impersonation: null }),
    }),
    { name: STORAGE_KEY, storage: createJSONStorage(() => platformStorage), skipHydration: true },
  ),
);

/** Reads the saved session, and follows it when it is changed from elsewhere. Runs once, after the platform is set. */
export async function startAuthStore(): Promise<void> {
  await useAuthStore.persist.rehydrate();
  // Refresh tokens rotate, so a tab must pick up the pair another tab just stored.
  getPlatform().auth.subscribe?.(() => void useAuthStore.persist.rehydrate());
}
