import {
  HttpNetworkError,
  type HttpRequest,
  type HttpStreamResult,
} from "@duckutils/platform/models";
import { getPlatform } from "@duckutils/platform/registry";
import { useAuthStore } from "@/hooks/useAuthStore";
import { ApiError } from "./ApiError";
import { refreshAccessToken } from "./HttpClient";
import { parseSseBlock, type SseEvent } from "./service";

interface StreamOptions {
  method?: "POST";
  body?: unknown;
  signal?: AbortSignal;
}

function toError({ status, data }: HttpStreamResult): ApiError {
  const envelope = data as { status?: string; message?: string; data?: unknown } | null;
  return new ApiError(
    status,
    envelope?.status ?? "",
    envelope?.message ?? "errors:other",
    envelope?.data,
  );
}

/** Opens the stream with the session's token; a 401 refreshes it once and tries again. */
async function connect(
  url: string,
  { method = "POST", body, signal }: StreamOptions,
  onChunk: (chunk: string) => void,
): Promise<void> {
  const open = (token?: string) => {
    const request: HttpRequest = {
      url,
      method,
      data: body,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    };
    return getPlatform().http.stream(request, onChunk, signal);
  };
  const sent = useAuthStore.getState().tokens?.accessToken;
  let result: HttpStreamResult;
  try {
    result = await open(sent);
    if (!result.ok && result.status === 401 && sent) {
      const current = useAuthStore.getState().tokens?.accessToken;
      const next = current && current !== sent ? current : await refreshAccessToken(sent);
      result = await open(next);
    }
  } catch (error) {
    if (error instanceof HttpNetworkError) throw new ApiError(0, "", "errors:unreachable");
    throw error;
  }
  if (!result.ok) throw toError(result);
}

/** A Server-Sent Events response, read as it arrives through the platform. */
export async function* apiStream(
  url: string,
  options: StreamOptions = {},
): AsyncGenerator<SseEvent> {
  // leaving the loop early must also cancel the call
  const controller = new AbortController();
  options.signal?.addEventListener("abort", () => controller.abort(options.signal?.reason));
  if (options.signal?.aborted) controller.abort(options.signal.reason);

  const chunks: string[] = [];
  let wake: (() => void) | null = null;
  let finished = false;
  let failure: { error: unknown } | null = null;
  const notify = () => {
    wake?.();
    wake = null;
  };
  void connect(url, { ...options, signal: controller.signal }, (chunk) => {
    chunks.push(chunk);
    notify();
  })
    .catch((error: unknown) => {
      failure = { error };
    })
    .finally(() => {
      finished = true;
      notify();
    });

  let buffer = "";
  try {
    for (;;) {
      const chunk = chunks.shift();
      if (chunk === undefined) {
        if (finished) break;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        continue;
      }
      buffer += chunk.replace(/\r\n/g, "\n");
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const parsed = parseSseBlock(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (parsed) yield parsed;
        end = buffer.indexOf("\n\n");
      }
    }
    if (failure) throw (failure as { error: unknown }).error;
    // The server can fail after the stream began and write its error answer into it.
    if (/"status"\s*:\s*"401\d{3}"/.test(buffer)) {
      throw new ApiError(401, "401000", "errors:sessionEnded");
    }
    // What is left was cut off mid-event, unless it reads as whole data.
    const rest = parseSseBlock(buffer);
    if (rest && typeof rest.data !== "string") yield rest;
  } finally {
    controller.abort();
  }
}
