import type { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from "axios";
import type { TokenPair } from "@/api/auth/models";
import { useAuthStore } from "@/hooks/useAuthStore";
import { ApiError } from "./ApiError";
import { createHttp, request, toApiError, unwrap } from "./request";
import { parseFileName } from "./service";

export const SESSION_ENDED_KEY = "duckutils-session-ended";

let refreshing: Promise<string> | null = null;

async function rotateTokens(staleAccessToken: string): Promise<string> {
  // Another tab may have rotated the pair while this one waited for the lock.
  await useAuthStore.persist.rehydrate();
  const { tokens, impersonation, setTokens, clear } = useAuthStore.getState();
  if (impersonation) {
    // the session as another user has no refresh: it ended, so the admin goes back to their own
    useAuthStore.getState().endImpersonation();
    window.location.assign("/admin/users");
    throw new ApiError(401, "401000", "The session as this user has ended.");
  }
  if (!tokens) throw new ApiError(401, "401000", "Your session has ended. Sign in again.");
  if (tokens.accessToken !== staleAccessToken) return tokens.accessToken;

  try {
    const next = await request<TokenPair>("/auth/refresh", {
      method: "POST",
      data: { refreshToken: tokens.refreshToken },
    });
    // The user may have logged out while the request was in flight.
    if (useAuthStore.getState().tokens?.refreshToken !== tokens.refreshToken) {
      throw new ApiError(401, "401000", "Your session has ended. Sign in again.");
    }
    setTokens(next);
    return next.accessToken;
  } catch (error) {
    // Only a rejected token ends the session; a network or server error does not.
    if (error instanceof ApiError && (error.httpStatus === 401 || error.httpStatus === 403)) {
      // read by the sign-in page, to say why the user is there
      sessionStorage.setItem(SESSION_ENDED_KEY, "1");
      clear();
    }
    throw error;
  }
}

/** One refresh at a time, shared by every caller in this tab and locked across tabs. */
export function refreshAccessToken(staleAccessToken: string): Promise<string> {
  refreshing ??= (
    navigator.locks
      ? navigator.locks.request("duckutils-auth-refresh", () => rotateTokens(staleAccessToken))
      : rotateTokens(staleAccessToken)
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

type RetryableConfig = InternalAxiosRequestConfig & { retried?: boolean };

/** Authenticated calls: attaches the access token and retries once after a refresh. */
const http = createHttp();

http.interceptors.request.use((config) => {
  const accessToken = useAuthStore.getState().tokens?.accessToken;
  // A retry already carries the new token.
  if (accessToken && !config.headers.has("Authorization")) {
    config.headers.set("Authorization", `Bearer ${accessToken}`);
  }
  return config;
});

http.interceptors.response.use(undefined, async (failure: AxiosError) => {
  const error = await toApiError(failure);
  // A disabled account cannot be fixed by refreshing.
  if (error.code === "403001") useAuthStore.getState().clear();

  const config = failure.config as RetryableConfig | undefined;
  const sent = String(config?.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (error.httpStatus !== 401 || !config || !sent || config.retried) throw error;

  // A late 401 from a request sent before the last refresh needs no new refresh.
  const current = useAuthStore.getState().tokens?.accessToken;
  const next = current && current !== sent ? current : await refreshAccessToken(sent);
  config.retried = true;
  config.headers.set("Authorization", `Bearer ${next}`);
  return http.request(config);
});

export const apiFetch = async <T>(url: string, config?: AxiosRequestConfig): Promise<T> =>
  unwrap<T>((await http.request({ ...config, url })).data);

/** A raw file response (no envelope). `fileName` is null if the header is not readable. */
export async function apiDownload(url: string) {
  const response = await http.get<Blob>(url, { responseType: "blob" });
  const disposition = response.headers["content-disposition"];
  const fileName = parseFileName(typeof disposition === "string" ? disposition : null);
  return { blob: response.data, fileName };
}

/** POSTs JSON and returns a raw file response (no envelope). */
export async function apiPostForBlob(url: string, data: unknown) {
  return (await http.post<Blob>(url, data, { responseType: "blob" })).data;
}
