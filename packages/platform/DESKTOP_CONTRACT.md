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

A file does not have to be base64: send it first in raw pieces (1 MiB each) and name it in a part.

```ts
invoke("upload_stage", bytes /* Uint8Array */, { headers: { "x-upload-id": uploadId } });  // appends; uploadId: [A-Za-z0-9-], up to 64
// part: { name: string; kind: "staged"; filename: string; contentType: string; uploadId: string }
invoke("upload_discard", { uploadId });    // only when http_upload is never called; it removes its own pieces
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
  chunks: number;                          // how many were sent: the answer can arrive before the last of them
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

## Browser (the user's browser, through the extension)

On the web the page talks to the extension with `chrome.runtime.sendMessage`. A desktop webview has no such access, so
the Rust side serves a WebSocket on `ws://127.0.0.1:47821`, started with the app. The extension connects to it, pairs
once with a code, and answers the app's calls. The page only uses the commands below
(`duckutils-desktop/src/browser.ts`). Used while `capabilities.browserExtension` is true.

### Commands

```ts
invoke("browser_request", { request: BrowserCall, timeoutMs?: number }) // → BrowserReply, never rejects for the browser
invoke("browser_status")                                               // → BrowserStatus
invoke("browser_pairing_code")                                         // → string, 8 characters
invoke("browser_pairing_reset")                                        // → void
listen("browser-status")                                               // payload: BrowserStatus
```

```ts
interface BrowserCall  { id: string; action: string; [more: string]: unknown }  // forwarded to the extension as it is
interface BrowserReply { id: string; ok: boolean; error?: string; code?: "not_connected" | "timeout"; [more: string]: unknown }
interface BrowserStatus { connected: boolean; extensionId?: string; version?: string }
```

- `browser_request`: `request` is the same JSON the web sends with `sendMessage` (`ExternalRequest` of
  `duckutils-extension/src/lib/protocol.ts`), and the reply is the extension's `ExternalResult`, unchanged. Without
  `timeoutMs` it waits 60 s, plus `seconds` of a `wait`, `attach` or `confirm`. A request is never sent twice.
- When the extension did not answer, the reply is `{ id, ok: false, code, error }`:
  `not_connected` / "The extension is not installed." (none connected, or it left while the call waited),
  `timeout` / "The browser did not answer in time.".
- `browser-status` is emitted when an extension connects or leaves, and on a reset.
- `browser_pairing_code`: 8 characters (Crockford base32: no I, L, O, U). The app accepts it in any case, with spaces
  or dashes, and reads O as 0 and I, L as 1. It works once: after a pairing there is a new one.
- `browser_pairing_reset`: a new secret and code; the connected extension gets `denied` and every token stops working.
- No live preview: the page takes `screenshot` calls one by one. A stream could be added later.

### Socket

- Only an upgrade whose `Origin` is `chrome-extension://fmpphmckdpfcaiomopjdollfbfcedcep` (Web Store) or
  `chrome-extension://klggplicefmehhpbaclogmkejbhompjb` (unpacked) is accepted; anything else gets HTTP 403. A build
  with any other id (such as `dist-store` loaded unpacked) is refused.
- Every frame is JSON text `{ id: string, type: string, payload: object }`.

| From      | `type`     | `payload`                             | When                                                      |
|-----------|------------|---------------------------------------|-----------------------------------------------------------|
| extension | `hello`    | `{ version, extensionId, token? }`    | first; `extensionId` must match the `Origin`              |
| extension | `pair`     | `{ code }`                            | right after a `hello` without `token`                     |
| app       | `paired`   | `{ token }`                           | the code was right: keep the token, you are connected     |
| app       | `ready`    | `{}`                                  | the token was right: you are connected                    |
| app       | `denied`   | `{}`                                  | wrong code or token, or reset: forget the token (then close 1008) |
| app       | `request`  | `ExternalRequest`                     | only after `paired` / `ready`                             |
| extension | `response` | `ExternalResult`                      | with the `id` of the `request` frame                      |
| app       | `ping`     | `{}`                                  | every 20 s (keeps the service worker alive)               |
| extension | `pong`     | `{}`                                  | answer to `ping`                                          |

- The extension has 10 s for `hello` and for `pair`. Silent for 60 s, it is dropped.
- Close 1013 means "try again later": another extension id is connected, or the app could not read its Keychain. The
  same id connecting again replaces its old socket.
- After 5 wrong codes in 60 s every code is `denied` until the minute is over.
- The token is an HMAC-SHA256 of the app's secret and the extension id. The secret and the code are in the Keychain
  (service `com.duckai.desktop`, account `pairing`).
- Known limit: the app does not prove itself to the extension. A program that takes the port while DuckAI is closed
  receives the token in `hello` and can send `request`s. Closing this needs a challenge and an HMAC on both sides.

## Capabilities

`Platform.capabilities` is read by the UI to show or hide a feature:

| Flag               | Meaning                                    | Web today                                  | Desktop |
|--------------------|--------------------------------------------|--------------------------------------------|---------|
| `browserExtension` | the DuckAI Chrome extension can be reached | `VITE_BROWSER_ENABLED` (prod on, dev off)  | `true` while the bridge is on (a getter: it turns `false` if Rust has no `browser_*` command, or with `VITE_DESKTOP_BROWSER=false`) |
| `localFiles`       | `Platform.files` exists                    | `false`                                    | yours   |
| `coding`           | coding tools are available                 | `false`                                    | yours   |

## Not routed through the platform yet

- **Live events** (`packages/app/src/lib/sync`): a worker opens `GET {apiUrl}/v1/events` with `fetch` and the access
  token itself. In the desktop webview it works only if the backend allows the webview's origin. If it must go
  through Rust too, it needs an `http_stream` call from the main thread instead of the worker.
- **Google sign-in** (`@react-oauth/google`) runs in the webview.
- Fetches of non-API URLs (images inside a document being exported to PDF) stay `fetch`.
