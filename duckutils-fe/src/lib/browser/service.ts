import { EXTENSION_IDS, isBrowserEnabled, PING_TIMEOUT_MS, REQUEST_TIMEOUT_MS } from "./constants.ts"; // with the extension: the tests run this file in Node
import type { BrowserRequest, BrowserResult } from "./models";

interface ChromeRuntime {
  lastError?: { message?: string };
  sendMessage?: (
    extensionId: string,
    message: unknown,
    callback: (response: unknown) => void,
  ) => void;
}

/** The page's `chrome.runtime`: missing on a page the extension does not accept, or without it. */
const runtime = () => (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;

// the errors below go to the assistant, not to the screen
const NO_EXTENSION = "The Duck extension is not available."; // i18n-ignore

const failed = (id: string, error: string): BrowserResult => ({ id, ok: false, error });

/** An answer from an id, or nothing: no extension is installed under it. */
type Attempt = { result: BrowserResult } | { missing: true };

/** The id that answered last: tried first from then on, so a request is not sent to the wrong one first. */
let answeringId: string | undefined;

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

/**
 * Hands one request to the extension and waits for its answer. The ids are tried in turn, the one that
 * answered last first, and only an id with no extension passes the request on to the next: a slow answer
 * does not, or a click could be done twice. It never throws: a missing extension, a timeout or a runtime
 * error come back as `{ ok: false, error }`.
 */
export async function askExtension(
  request: BrowserRequest,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<BrowserResult> {
  const ids = answeringId
    ? [answeringId, ...EXTENSION_IDS.filter((id) => id !== answeringId)]
    : EXTENSION_IDS;

  for (const extensionId of ids) {
    const attempt = await sendTo(extensionId, request, timeoutMs);
    if ("result" in attempt) {
      answeringId = extensionId;
      return attempt.result;
    }
  }

  answeringId = undefined;
  return failed(request.id, "The extension is not installed."); // i18n-ignore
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
