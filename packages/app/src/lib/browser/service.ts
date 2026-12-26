import {
  EXTENSION_IDS,
  isBrowserEnabled,
  PING_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
} from "./constants.ts"; // with the extension: the tests run this file in Node
import type { BarState, BrowserRequest, BrowserResult } from "./models";

type ModeName = "manual" | "auto" | "full";
let readMode: (() => ModeName) | undefined;

// the errors below go to the assistant, not to the screen
const NO_EXTENSION = "The Duck extension is not available."; // i18n-ignore

/** Where the user's permission mode is read from; set once by the store, so this file needs no store. */
export function provideMode(read: () => ModeName) {
  readMode = read;
}

interface ChromeRuntime {
  lastError?: { message?: string };
  sendMessage?: (
    extensionId: string,
    message: unknown,
    callback: (response: unknown) => void,
  ) => void;
  connect?: (extensionId: string, info: { name: string }) => ChromePort;
}

/** A long-lived connection to the extension. */
export interface ChromePort {
  postMessage: (message: unknown) => void;
  disconnect: () => void;
  onMessage: { addListener: (listener: (message: unknown) => void) => void };
  onDisconnect: { addListener: (listener: () => void) => void };
}

/** The page's `chrome.runtime`: missing on a page the extension does not accept, or without it. */
export const runtime = () =>
  (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;

const failed = (id: string, error: string): BrowserResult => ({ id, ok: false, error });

/** An answer from an id, or nothing: no extension is installed under it. */
type Attempt = { result: BrowserResult } | { missing: true };

/** The id that answered last: tried first from then on, so a request is not sent to the wrong one first. */
let answeringId: string | undefined;

/** The ids to try, the one that answered last first. */
export const idsInOrder = () =>
  answeringId ? [answeringId, ...EXTENSION_IDS.filter((id) => id !== answeringId)] : EXTENSION_IDS;

/** A connection worked with this id: it is the one to try first from now on. */
export const rememberId = (id: string) => {
  answeringId = id;
};

/** Sends the request to one id. It is `missing` only when the id has no extension; a timeout is an answer. */
function sendTo(extensionId: string, request: BrowserRequest, timeoutMs: number): Promise<Attempt> {
  return new Promise((resolve) => {
    const chromeRuntime = runtime();
    if (typeof chromeRuntime?.sendMessage !== "function") {
      resolve({ result: failed(request.id, NO_EXTENSION) });
      return;
    }

    const timer = setTimeout(
      // i18n-ignore
      () => resolve({ result: failed(request.id, "The browser did not answer in time.") }),
      timeoutMs,
    );
    const settle = (attempt: Attempt) => {
      clearTimeout(timer);
      resolve(attempt);
    };

    try {
      chromeRuntime.sendMessage(extensionId, request, (response) => {
        const problem = runtime()?.lastError?.message;
        if (problem) {
          // "Receiving end does not exist": nothing is installed under this id
          settle({ missing: true });
        } else if (typeof response === "object" && response !== null && "ok" in response) {
          settle({ result: { ...(response as BrowserResult), id: request.id } });
        } else {
          settle({ result: failed(request.id, "The extension sent no answer.") }); // i18n-ignore
        }
      });
    } catch (error) {
      settle({ result: failed(request.id, error instanceof Error ? error.message : NO_EXTENSION) });
    }
  });
}

/** "wait" and "attach" take as long as they are asked to; the extension's own work comes on top. */
function timeoutOf(request: BrowserRequest) {
  const isLong = request.action === "wait" || request.action === "attach";
  const seconds = isLong && typeof request.seconds === "number" ? request.seconds : 0;
  return REQUEST_TIMEOUT_MS + Math.max(0, seconds) * 1000;
}

/**
 * Hands one request to the extension and waits for its answer. The ids are tried in turn, the one that
 * answered last first, and only an id with no extension passes the request on to the next: a slow answer
 * does not, or a click could be done twice. It never throws: a missing extension, a timeout or a runtime
 * error come back as `{ ok: false, error }`.
 */
export async function askExtension(
  request: BrowserRequest,
  timeoutMs = timeoutOf(request),
): Promise<BrowserResult> {
  // the mode is the user's setting, never the model's: every request carries it, and `auto` for older extensions
  const given = readMode?.();
  const stamped: BrowserRequest = given
    ? { ...request, mode: given, auto: given !== "manual" }
    : request;
  for (const extensionId of idsInOrder()) {
    const attempt = await sendTo(extensionId, stamped, timeoutMs);
    if ("result" in attempt) {
      answeringId = extensionId;
      return attempt.result;
    }
  }

  answeringId = undefined;
  return failed(request.id, "The extension is not installed."); // i18n-ignore
}

let bars = 0;

/**
 * Tells the bar over the controlled page what DuckAI is doing. Fire and forget: the page never waits for it and an
 * extension without the action, or none at all, changes nothing.
 */
export function setBar(state: BarState, label?: string) {
  if (!isBrowserEnabled()) return;
  bars += 1;
  void askExtension({ id: `bar-${bars}`, action: "bar", state, label }, PING_TIMEOUT_MS).catch(
    () => {},
  );
}

let pings = 0;

/** Whether the extension is there and accepts this page. */
export async function pingExtension(enabled = isBrowserEnabled()): Promise<boolean> {
  // switched off: the extension is not even asked
  if (!enabled) return false;
  pings += 1;
  const result = await askExtension({ id: `ping-${pings}`, action: "ping" }, PING_TIMEOUT_MS);
  return result.ok;
}
