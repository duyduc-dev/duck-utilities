/** The API through Rust (packages/platform/DESKTOP_CONTRACT.md): UI → commands → backend. */
import {
  HttpNetworkError,
  type HttpRequest,
  type HttpResponse,
  type HttpStreamResult,
  type PlatformHttp,
} from "@duckutils/platform/models";
import { Channel, invoke } from "@tauri-apps/api/core";

/** How much of a file goes to Rust in one message. */
const PIECE_BYTES = 1024 * 1024;

interface ResponsePayload {
  status: number;
  headers: Record<string, string>;
  body:
    | { kind: "json"; value: unknown }
    | { kind: "text"; value: string }
    | { kind: "bytes"; base64: string };
}

interface StreamPayload {
  status: number;
  ok: boolean;
  data: unknown;
  chunks: number;
}

type UploadPart =
  | { name: string; kind: "text"; value: string }
  | { name: string; kind: "staged"; filename: string; contentType: string; uploadId: string };

/** A rejected command as the error the app knows. */
function toError(error: unknown): unknown {
  const { kind, message } = (error ?? {}) as { kind?: string; message?: string };
  if (kind === "network") return new HttpNetworkError(message, { cause: error });
  if (kind === "aborted") return new DOMException("The call was cancelled", "AbortError");
  return new Error(message ?? String(error), { cause: error });
}

/** Runs a command that can be cancelled by its request id. */
async function cancellable<T>(
  signal: AbortSignal | undefined,
  run: (requestId: string) => Promise<T>,
): Promise<T> {
  signal?.throwIfAborted();
  const requestId = crypto.randomUUID();
  const cancel = () => void invoke("http_cancel", { requestId });
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    return await run(requestId);
  } catch (error) {
    throw toError(error);
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

function toResponse<T>({ status, headers, body }: ResponsePayload): HttpResponse<T> {
  if (body.kind !== "bytes") return { status, headers, data: body.value as T };
  const bytes = Uint8Array.from(atob(body.base64), (char) => char.charCodeAt(0));
  return { status, headers, data: new Blob([bytes], { type: headers["content-type"] }) as T };
}

async function request<T = unknown>(req: HttpRequest): Promise<HttpResponse<T>> {
  const response = await cancellable(req.signal, (requestId) =>
    invoke<ResponsePayload>("http_request", {
      request: {
        requestId,
        method: req.method ?? "GET",
        url: req.url,
        headers: req.headers,
        params: req.params,
        data: req.data,
        responseType: req.responseType ?? "json",
      },
    }),
  );
  return toResponse<T>(response);
}

/** Sends a file to Rust piece by piece, so it is never held twice or turned into text. */
async function stage(file: Blob, uploadId: string, signal?: AbortSignal): Promise<void> {
  // at least once: an empty file must exist too
  for (let at = 0; at === 0 || at < file.size; at += PIECE_BYTES) {
    signal?.throwIfAborted();
    const piece = new Uint8Array(await file.slice(at, at + PIECE_BYTES).arrayBuffer());
    await invoke("upload_stage", piece, { headers: { "x-upload-id": uploadId } });
  }
}

async function upload<T = unknown>(
  req: HttpRequest & { data: FormData },
): Promise<HttpResponse<T>> {
  const staged: string[] = [];
  try {
    const parts: UploadPart[] = [];
    for (const [name, value] of req.data.entries()) {
      if (typeof value === "string") {
        parts.push({ name, kind: "text", value });
        continue;
      }
      const uploadId = crypto.randomUUID();
      staged.push(uploadId);
      await stage(value, uploadId, req.signal);
      parts.push({ name, kind: "staged", filename: value.name, contentType: value.type, uploadId });
    }
    const onProgress = new Channel<{ loaded: number; total: number }>();
    onProgress.onmessage = (progress) => req.onUploadProgress?.(progress);
    const response = await cancellable(req.signal, (requestId) =>
      invoke<ResponsePayload>("http_upload", {
        request: {
          requestId,
          method: req.method ?? "POST",
          url: req.url,
          headers: req.headers,
          parts,
          onProgress,
        },
      }),
    );
    return toResponse<T>(response);
  } catch (error) {
    // Rust removes them after a call; this is for one that never got that far
    for (const uploadId of staged) void invoke("upload_discard", { uploadId });
    throw error;
  }
}

async function stream(
  req: HttpRequest,
  onChunk: (chunk: string) => void,
  signal: AbortSignal | undefined = req.signal,
): Promise<HttpStreamResult> {
  let received = 0;
  let expected = Number.POSITIVE_INFINITY;
  let allReceived = () => {};
  const channel = new Channel<string>();
  channel.onmessage = (chunk) => {
    if (signal?.aborted) return;
    received += 1;
    onChunk(chunk);
    if (received >= expected) allReceived();
  };
  const result = await cancellable(signal, (requestId) =>
    invoke<StreamPayload>("http_stream", {
      request: {
        requestId,
        method: req.method ?? "POST",
        url: req.url,
        headers: req.headers,
        data: req.data,
        onChunk: channel,
      },
    }),
  );
  // the answer of the command can arrive before the last chunks of its channel
  if (received < result.chunks) {
    expected = result.chunks;
    await new Promise<void>((resolve) => {
      allReceived = resolve;
      signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    signal?.throwIfAborted();
  }
  return { status: result.status, ok: result.ok, data: result.data };
}

export const tauriHttp: PlatformHttp = { request, upload, stream };
