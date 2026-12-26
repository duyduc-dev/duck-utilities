import { apiFetch, request, SESSION_ENDED_KEY } from "@/lib/http";
import { useAuthStore } from "@/hooks/useAuthStore";
import { clearDrafts } from "@/utilities/draft";
import type {
  LoginRequest,
  RegisterRequest,
  TokenPair,
  UpdateProfileRequest,
  User,
} from "./models";

async function startSession(path: string, body: unknown): Promise<void> {
  const tokens = await request<TokenPair>(path, { method: "POST", data: body });
  sessionStorage.removeItem(SESSION_ENDED_KEY);
  useAuthStore.getState().setTokens(tokens);
}

export const login = (values: LoginRequest) => startSession("/auth/login", values);

/** `accessToken` is from Google's sign-in window; the answer is the same as for a password login. */
export const loginWithGoogle = (accessToken: string) =>
  startSession("/auth/google", { accessToken });

export const register = (values: RegisterRequest) => startSession("/auth/register", values);

export const fetchCurrentUser = () => apiFetch<User>("/auth/me");

export const updateProfile = (data: UpdateProfileRequest) =>
  apiFetch<User>("/auth/me", { method: "PATCH", data });

/** `picture` is the square the user cut out. */
export const uploadAvatar = (picture: Blob) => {
  const body = new FormData();
  body.set("file", picture, picture.type === "image/webp" ? "avatar.webp" : "avatar.jpg");
  return apiFetch<User>("/auth/me/avatar", { method: "POST", data: body });
};

export const removeAvatar = () => apiFetch<User>("/auth/me/avatar", { method: "DELETE" });

/** Ends every session of the user, this one included; the local one is ended with `logout`. */
export const logoutAll = () => apiFetch<void>("/auth/logout-all", { method: "POST" });

export async function logout(): Promise<void> {
  const { tokens, impersonation } = useAuthStore.getState();
  useAuthStore.getState().clear();
  // what was typed is not for whoever signs in next
  clearDrafts();

  // an admin signed in as a user also ends their own session; the user's access token has no refresh token
  const refreshTokens = [tokens?.refreshToken, impersonation?.adminTokens.refreshToken].filter(
    Boolean,
  );
  // The local session is already gone; revoking on the server is best effort.
  await Promise.all(
    refreshTokens.map((refreshToken) =>
      request("/auth/logout", { method: "POST", data: { refreshToken } }).catch(() => {}),
    ),
  );
}
