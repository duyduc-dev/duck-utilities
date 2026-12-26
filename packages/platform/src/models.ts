export type PlatformKind = "web" | "desktop";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type HttpParams = Record<string, string | number | boolean | undefined>;

/** A call to the API. `url` is the path after the API base, such as "/auth/me". */
export interface HttpRequest {
  url: string;
  method?: HttpMethod;
  /** Sent as they are. The session's `Authorization` header is added by the app, not here. */
  headers?: Record<string, string>;
  params?: HttpParams;
  /** What is sent as JSON, or, for `upload`, a `FormData`. */
  data?: unknown;
  /** `blob` for a file: `data` of the response is then a `Blob`. */
  responseType?: "json" | "blob";
  signal?: AbortSignal;
  /** Only read by `upload`. */
  onUploadProgress?: (event: UploadProgress) => void;
}

export interface UploadProgress {
  loaded: number;
  total?: number;
}

/** The answer to any status, errors included: what to do with a status is the app's call. */
export interface HttpResponse<T = unknown> {
  status: number;
  /** Names in lower case. */
  headers: Record<string, string>;
  /** Parsed JSON (or the text when it is not JSON), or a `Blob` for `responseType: "blob"`. */
  data: T;
}

/** What `stream` says once the server has answered. A failed status carries the body the server sent. */
export interface HttpStreamResult {
  status: number;
  ok: boolean;
  /** Parsed JSON body of a failed answer; null when it had none. */
  data: unknown;
}

/** The call could not be made or was cancelled: there is no answer. */
export class HttpNetworkError extends Error {
  constructor(message = "network error", options?: ErrorOptions) {
    super(message, options);
    this.name = "HttpNetworkError";
  }
}

export interface PlatformHttp {
  /** Sends the call and gives back whatever status came. Throws `HttpNetworkError` when there is no answer. */
  request<T = unknown>(request: HttpRequest): Promise<HttpResponse<T>>;
  /** A call whose `data` is a `FormData`, with progress. Same answer and errors as `request`. */
  upload<T = unknown>(request: HttpRequest & { data: FormData }): Promise<HttpResponse<T>>;
  /**
   * Opens a Server-Sent Events call and hands over the text as it arrives, decoded as UTF-8.
   * Resolves when the stream ends or the server answered with a failed status (then `onChunk` was never called).
   * Throws `HttpNetworkError` when no answer came; a cancelled `signal` rejects with an `AbortError`.
   */
  stream(
    request: HttpRequest,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
  ): Promise<HttpStreamResult>;
}

export interface PlatformAuth {
  /** The saved session, as the text the app wrote with `setToken`; null when there is none. */
  getToken(): string | null | Promise<string | null>;
  setToken(value: string): void | Promise<void>;
  clear(): void | Promise<void>;
  /** Calls back when the session was changed from elsewhere (another tab). Returns how to stop. */
  subscribe?(listener: () => void): () => void;
}

export interface PickOptions {
  multiple?: boolean;
  /** Extensions without the dot, such as ["pdf", "docx"]. */
  extensions?: string[];
}

/** Desktop only: files on the disk, by path. */
export interface PlatformFiles {
  /** The paths chosen; empty when the dialog was cancelled. */
  pick(options?: PickOptions): Promise<string[]>;
  read(path: string): Promise<Uint8Array>;
  write(path: string, data: Uint8Array): Promise<void>;
}

export interface PlatformCapabilities {
  localFiles: boolean;
  coding: boolean;
  /** The DuckAI browser extension can be used from this app. */
  browserExtension: boolean;
}

export interface Platform {
  kind: PlatformKind;
  /** Where the API lives, for what builds a link to it (an avatar, the live events). */
  apiUrl: string;
  http: PlatformHttp;
  auth: PlatformAuth;
  files?: PlatformFiles;
  openExternal(url: string): void | Promise<void>;
  capabilities: PlatformCapabilities;
  /**
   * Pixels at the top of the window that the system draws over the page (the buttons of a window with an overlay
   * title bar). The app keeps its content below them. 0 when absent.
   */
  titlebarInset?: number;
}
