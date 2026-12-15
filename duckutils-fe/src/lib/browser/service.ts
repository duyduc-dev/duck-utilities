import { EXTENSION_ID, isBrowserEnabled, PING_TIMEOUT_MS, REQUEST_TIMEOUT_MS } from "./constants.ts"; // with the extension: the tests run this file in Node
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

/**
 * Hands one request to the extension and waits for its answer. It never throws: a missing extension, a
 * timeout or a runtime error come back as `{ ok: false, error }`.
 */
export function askExtension(
  request: BrowserRequest,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<BrowserResult> {
  return new Promise((resolve) => {
    const chromeRuntime = runtime();
    if (typeof chromeRuntime?.sendMessage !== "function") {
      resolve(failed(request.id, NO_EXTENSION));
      return;
    }

    const timer = setTimeout(
      // i18n-ignore
      () => resolve(failed(request.id, "The browser did not answer in time.")),
      timeoutMs,
    );
    const settle = (result: BrowserResult) => {
      clearTimeout(timer);
      resolve(result);
    };

    try {
      chromeRuntime.sendMessage(EXTENSION_ID, request, (response) => {
        const problem = runtime()?.lastError?.message;
        if (problem) {
          settle(failed(request.id, problem));
        } else if (typeof response === "object" && response !== null && "ok" in response) {
          settle({ ...(response as BrowserResult), id: request.id });
        } else {
          settle(failed(request.id, "The extension sent no answer.")); // i18n-ignore
        }
      });
    } catch (error) {
      settle(failed(request.id, error instanceof Error ? error.message : NO_EXTENSION));
    }
  });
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
