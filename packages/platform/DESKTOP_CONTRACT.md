# Desktop contract: what the Rust side must provide

The shared app (`packages/app`) never talks to the network or the disk itself. It asks a `Platform`
(`src/models.ts`). On the web, `createWebPlatform` answers with axios, `fetch` and `localStorage`. On the desktop,
`duckutils-desktop/src/platform.ts` must answer through Tauri commands, so the path is
**UI → Rust → backend**. Until the commands below exist, that file returns the web platform with
`kind: "desktop"`.

The app is written so that all of this holds:

- The app adds the `Authorization` header itself, from the session it reads with `auth_get`.
  The commands send headers as given and never add one. (If you prefer to keep the tokens out of JS, the
  contract changes: say so and `HttpClient` will drop the header and the refresh logic.)
- A failed HTTP status is not an error: the command **returns** it (`status: 401`) and the app decides
  (refresh, retry, show a message). Only "no answer" rejects.
- `url` is always the path after the API base (`"/auth/me"`). Rust owns the base URL (`VITE_API_URL` of the build or
  a setting) and joins them. `Platform.apiUrl` in the webview must hold the same base, for links the app builds.

Every command takes one argument object (`invoke("http_request", { request })`). Names are `snake_case`
for commands, `camelCase` for JSON fields.

## Errors

A command **rejects** only when there is no answer, with:

```ts
type CommandError =
  | { kind: "network"; message: string }   // DNS, connect, TLS, timeout, body cut: becomes HttpNetworkError
  | { kind: "aborted" }                    // cancelled with http_cancel: becomes an AbortError
  | { kind: "internal"; message: string }  // a bug on the Rust side
```

## `http_request`

`Platform.http.request` for JSON and downloads.

```ts
interface HttpRequestPayload {
  requestId: string;                       // made by the webview (crypto.randomUUID()), used by http_cancel
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;                             // "/v1/conversations/page"
  headers?: Record<string, string>;
  params?: Record<string, string | number | boolean>;   // query string; skip undefined
  data?: unknown;                          // JSON body; send Content-Type: application/json when present
  responseType: "json" | "blob";
}

interface HttpResponsePayload {
  status: number;                          // any status
  headers: Record<string, string>;         // names in lower case (the app reads "content-disposition")
  body:
    | { kind: "json"; value: unknown }     // responseType "json" and the body parsed as JSON
    | { kind: "text"; value: string }      // responseType "json" but not JSON (axios gives the text too)
    | { kind: "bytes"; base64: string };   // responseType "blob": raw bytes, for ANY status
}
```

For `responseType: "blob"` the body is returned as bytes even for an error status: the app reads the JSON envelope
out of it.

## `http_upload`

`Platform.http.upload`: a `FormData` the webview cannot send over IPC as it is, so it is turned into parts.

```ts
interface HttpUploadPayload {
  requestId: string;
  method: "POST" | "PUT" | "PATCH";
  url: string;
  headers?: Record<string, string>;        // no Content-Type: Rust sets the multipart boundary
  parts: Array<
    | { name: string; kind: "text"; value: string }
    | { name: string; kind: "bytes"; filename: string; contentType: string; base64: string }
  >;
  onProgress: Channel<{ loaded: number; total?: number }>;   // tauri::ipc::Channel, bytes of the body sent
}
// returns HttpResponsePayload, like http_request (responseType "json")
```

## `http_stream`

`Platform.http.stream`: Server-Sent Events (the chat). The app parses the events; Rust only forwards text.

```ts
interface HttpStreamPayload {
  requestId: string;
  method: "POST";
  url: string;
  headers?: Record<string, string>;        // add Accept: text/event-stream
  data?: unknown;                          // JSON body
  onChunk: Channel<string>;                // text as it arrives, decoded as UTF-8 (never split inside a character)
}

interface HttpStreamResultPayload {
  status: number;
  ok: boolean;                             // 2xx
  data: unknown;                           // when !ok: the body parsed as JSON, else null. onChunk was never called
}
```

It returns when the stream ends (`ok: true`) or at once for a failed status. Cancelling (`http_cancel`) rejects with
`{ kind: "aborted" }`. Keep the connection open as long as the backend does: no read timeout on the stream.

## `http_cancel`

```ts
invoke("http_cancel", { requestId });      // no-op when the request is over; the request then rejects "aborted"
```

## `auth_get`, `auth_set`, `auth_clear`

The saved session, in the system Keychain (`keyring` crate; service `com.duckai.desktop`, account `session`).
The value is a **string the app wrote** (a JSON text with the tokens): store it as it is, do not parse it.

```ts
invoke("auth_get")                         // → string | null
invoke("auth_set", { value: string })      // → void
invoke("auth_clear")                       // → void
```

Cross-window change events are optional: if a second window can change the session, emit the Tauri event
`auth://changed` after `auth_set` / `auth_clear` and the platform will call `Platform.auth.subscribe`'s listener.

## Optional (desktop only)

Needed only when `capabilities.localFiles` is turned on.

```ts
invoke("files_pick", { options: { multiple?: boolean; extensions?: string[] } })  // → string[] (paths; [] if cancelled)
invoke("files_read",  { path })                                                    // → base64 string
invoke("files_write", { path, base64 })                                            // → void
invoke("open_external", { url })                                                   // → void (http/https only)
```

## Capabilities

`Platform.capabilities` is read by the UI to show or hide a feature:

| Flag               | Meaning                                    | Web today                                  | Desktop |
|--------------------|--------------------------------------------|--------------------------------------------|---------|
| `browserExtension` | the DuckAI Chrome extension can be reached | `VITE_BROWSER_ENABLED` (prod on, dev off)  | `false` |
| `localFiles`       | `Platform.files` exists                    | `false`                                    | yours   |
| `coding`           | coding tools are available                 | `false`                                    | yours   |

## Not routed through the platform yet

- **Live events** (`packages/app/src/lib/sync`): a worker opens `GET {apiUrl}/v1/events` with `fetch` and the access
  token itself. In the desktop webview it works only if the backend allows the webview's origin. If it must go
  through Rust too, it needs an `http_stream` call from the main thread instead of the worker.
- **Google sign-in** (`@react-oauth/google`) runs in the webview.
- Fetches of non-API URLs (images inside a document being exported to PDF) stay `fetch`.
