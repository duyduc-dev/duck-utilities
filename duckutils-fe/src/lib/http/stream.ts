import { useAuthStore } from "@/hooks/useAuthStore";
import { ApiError } from "./ApiError";
import { refreshAccessToken } from "./HttpClient";
import { API_URL } from "./request";

interface SseEvent {
  event: string;
  data: unknown;
}

interface StreamOptions {
  method?: "POST";
  body?: unknown;
  signal?: AbortSignal;
}

async function open(url: string, { method = "POST", body, signal }: StreamOptions, token?: string) {
  const headers: Record<string, string> = { Accept: "text/event-stream" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(API_URL + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
}

async function toError(response: Response): Promise<ApiError> {
  const envelope = (await response.json().catch(() => null)) as {
    status?: string;
    message?: string;
  } | null;
  return new ApiError(
    response.status,
    envelope?.status ?? "",
    envelope?.message ?? "Something went wrong. Try again.",
  );
}

/** Opens the stream with the session's token; a 401 refreshes it once and tries again. */
async function connect(url: string, options: StreamOptions): Promise<Response> {
  const sent = useAuthStore.getState().tokens?.accessToken;
  let response: Response;
  try {
    response = await open(url, options, sent);
    if (response.status === 401 && sent) {
      const current = useAuthStore.getState().tokens?.accessToken;
      const next = current && current !== sent ? current : await refreshAccessToken(sent);
      response = await open(url, options, next);
    }
  } catch (error) {
    if (
      error instanceof ApiError ||
      (error instanceof DOMException && error.name === "AbortError")
    ) {
      throw error;
    }
    throw new ApiError(0, "", "Cannot reach the server. Try again.");
  }
  if (!response.ok) throw await toError(response);
  return response;
}

function parseBlock(block: string): SseEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  if (!data.length) return null;
  const text = data.join("\n");
  try {
    return { event, data: JSON.parse(text) };
  } catch {
    return { event, data: text };
  }
}

/** A Server-Sent Events response, read with fetch because axios cannot stream in the browser. */
export async function* apiStream(
  url: string,
  options: StreamOptions = {},
): AsyncGenerator<SseEvent> {
  const response = await connect(url, options);
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value.replace(/\r\n/g, "\n");
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const parsed = parseBlock(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (parsed) yield parsed;
        end = buffer.indexOf("\n\n");
      }
    }
    // The server can fail after the stream began and write its error answer into it.
    if (/"status"\s*:\s*"401\d{3}"/.test(buffer)) {
      throw new ApiError(401, "401000", "Your session has ended. Sign in again.");
    }
    // What is left was cut off mid-event, unless it reads as whole data.
    const rest = parseBlock(buffer);
    if (rest && typeof rest.data !== "string") yield rest;
  } finally {
    void reader.cancel().catch(() => {});
  }
}
