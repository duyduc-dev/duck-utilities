import { apiFetch } from "@/lib/http";
import { request } from "@/lib/http";
import { useAuthStore } from "@/hooks/useAuthStore";
import type { LoginRequest, RegisterRequest, TokenPair, User } from "./models";

async function startSession(path: string, body: unknown): Promise<void> {
  const tokens = await request<TokenPair>(path, { method: "POST", data: body });
  useAuthStore.getState().setTokens(tokens);
}

export const login = (values: LoginRequest) => startSession("/auth/login", values);

/** `credential` is the Google ID token; the answer is the same as for a password login. */
export const loginWithGoogle = (credential: string) =>
  startSession("/auth/google", { credential });

export const register = (values: RegisterRequest) => startSession("/auth/register", values);

export const fetchCurrentUser = () => apiFetch<User>("/auth/me");

export async function logout(): Promise<void> {
  const refreshToken = useAuthStore.getState().tokens?.refreshToken;
  useAuthStore.getState().clear();
  if (!refreshToken) return;
  // The local session is already gone; revoking on the server is best effort.
  await request("/auth/logout", { method: "POST", data: { refreshToken } }).catch(() => {});
}
