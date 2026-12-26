import axios from "axios";
import {
  HttpNetworkError,
  type HttpRequest,
  type HttpResponse,
  type HttpStreamResult,
  type Platform,
  type PlatformAuth,
  type PlatformHttp,
} from "../models";
import { createExtensionBridge } from "./browserBridge";
import { AUTH_STORAGE_KEY, extensionIds, isAbort, toHeaders } from "./service";

export { isBrowserFeatureOn } from "./service";

export interface WebPlatformOptions {
  /** Base of the API, such as "https://api.duckai.asia/api". */
  apiUrl: string;
  /** Whether the DuckAI browser extension can be used from this app. */
  browserExtension: boolean;
  /** An id of the extension to try before the published ones (a build of it with its own key). */
  extensionId?: string;
}

function createWebHttp(apiUrl: string): PlatformHttp {
  // every status is an answer: the app decides what a 401 or a 403 means
  const client = axios.create({ baseURL: apiUrl, validateStatus: () => true });

  async function request<T = unknown>(req: HttpRequest): Promise<HttpResponse<T>> {
    const { onUploadProgress, ...rest } = req;
    try {
      const response = await client.request<T>({
        ...rest,
        onUploadProgress: onUploadProgress
          ? (event) => onUploadProgress({ loaded: event.loaded, total: event.total })
          : undefined,
      });
      return { status: response.status, headers: toHeaders(response.headers), data: response.data };
    } catch (error) {
      throw new HttpNetworkError("the call got no answer", { cause: error });
    }
  }

  async function stream(
    req: HttpRequest,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
  ): Promise<HttpStreamResult> {
    const headers: Record<string, string> = { Accept: "text/event-stream", ...req.headers };
    if (req.data !== undefined) headers["Content-Type"] = "application/json";
    let response: Response;
    try {
      response = await fetch(apiUrl + req.url, {
        method: req.method ?? "POST",
        headers,
        body: req.data === undefined ? undefined : JSON.stringify(req.data),
        signal,
      });
    } catch (error) {
      if (isAbort(error)) throw error;
      throw new HttpNetworkError("the call got no answer", { cause: error });
    }
    if (!response.ok) {
      return { status: response.status, ok: false, data: await response.json().catch(() => null) };
    }
    if (!response.body) return { status: response.status, ok: true, data: null };
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        onChunk(value);
      }
    } finally {
      void reader.cancel().catch(() => {});
    }
    return { status: response.status, ok: true, data: null };
  }

  return { request, upload: request, stream };
}

function createWebAuth(): PlatformAuth {
  return {
    getToken: () => window.localStorage.getItem(AUTH_STORAGE_KEY),
    setToken: (value) => window.localStorage.setItem(AUTH_STORAGE_KEY, value),
    clear: () => window.localStorage.removeItem(AUTH_STORAGE_KEY),
    // refresh tokens rotate, so a tab must pick up the pair another tab just stored
    subscribe: (listener) => {
      const handleStorage = (event: StorageEvent) => {
        if (event.key === AUTH_STORAGE_KEY) listener();
      };
      window.addEventListener("storage", handleStorage);
      return () => window.removeEventListener("storage", handleStorage);
    },
  };
}

/** The browser: the API is called directly and the session lives in local storage. */
export function createWebPlatform({
  apiUrl,
  browserExtension,
  extensionId,
}: WebPlatformOptions): Platform {
  return {
    kind: "web",
    apiUrl,
    http: createWebHttp(apiUrl),
    auth: createWebAuth(),
    openExternal: (url) => {
      window.open(url, "_blank", "noopener,noreferrer");
    },
    capabilities: { localFiles: false, coding: false, browserExtension },
    browser: browserExtension ? createExtensionBridge(extensionIds(extensionId)) : undefined,
  };
}
