import type { HttpRequest, HttpResponse } from "@duckutils/platform/models";
import type { TokenPair } from "@/api/auth/models";
import { useAuthStore } from "@/hooks/useAuthStore";
import { ApiError } from "./ApiError";
import { isOk, request, send, toApiError, unwrap, type ApiRequest } from "./request";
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
    throw new ApiError(401, "401000", "errors:impersonationEnded");
  }
  if (!tokens) throw new ApiError(401, "401000", "errors:sessionEnded");
  if (tokens.accessToken !== staleAccessToken) return tokens.accessToken;

  try {
    const next = await request<TokenPair>("/auth/refresh", {
      method: "POST",
      data: { refreshToken: tokens.refreshToken },
    });
    // The user may have logged out while the request was in flight.
    if (useAuthStore.getState().tokens?.refreshToken !== tokens.refreshToken) {
      throw new ApiError(401, "401000", "errors:sessionEnded");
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

/** The `Authorization` header of a call, whatever the case of its name. */
function authorizationOf(headers: Record<string, string> = {}): string {
  const name = Object.keys(headers).find((key) => key.toLowerCase() === "authorization");
  return name ? headers[name] : "";
}

/** Authenticated calls: attaches the access token and retries once after a refresh. */
async function sendAuthenticated(call: HttpRequest, retried = false): Promise<HttpResponse> {
  const accessToken = useAuthStore.getState().tokens?.accessToken;
  const headers = { ...call.headers };
  // A retry already carries the new token.
  if (accessToken && !authorizationOf(headers)) headers.Authorization = `Bearer ${accessToken}`;

  const response = await send({ ...call, headers });
  if (isOk(response)) return response;

  const error = await toApiError(response);
  // A disabled account cannot be fixed by refreshing.
  if (error.code === "403001") useAuthStore.getState().clear();

  const sent = authorizationOf(headers).replace("Bearer ", "");
  if (error.httpStatus !== 401 || !sent || retried) throw error;

  // A late 401 from a request sent before the last refresh needs no new refresh.
  const current = useAuthStore.getState().tokens?.accessToken;
  const next = current && current !== sent ? current : await refreshAccessToken(sent);
  return sendAuthenticated(
    { ...call, headers: { ...headers, Authorization: `Bearer ${next}` } },
    true,
  );
}

export const apiFetch = async <T>(url: string, config?: ApiRequest): Promise<T> =>
  unwrap<T>((await sendAuthenticated({ ...config, url })).data);

/** A raw file response (no envelope). `fileName` is null if the header is not readable. */
export async function apiDownload(url: string) {
  const response = await sendAuthenticated({ url, responseType: "blob" });
  const fileName = parseFileName(response.headers["content-disposition"] ?? null);
  return { blob: response.data as Blob, fileName };
}

/** POSTs JSON and returns a raw file response (no envelope). */
export async function apiPostForBlob(url: string, data: unknown) {
  return (await sendAuthenticated({ url, method: "POST", data, responseType: "blob" }))
    .data as Blob;
}
