import type {
  BrowserCall,
  BrowserFrame,
  BrowserPreviewHandlers,
  BrowserReply,
  BrowserStatus,
  PlatformBrowser,
} from "../models";
import { PING_TIMEOUT_MS, REQUEST_TIMEOUT_MS } from "./service";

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
interface ChromePort {
  postMessage: (message: unknown) => void;
  disconnect: () => void;
  onMessage: { addListener: (listener: (message: unknown) => void) => void };
  onDisconnect: { addListener: (listener: () => void) => void };
}

/** An answer from an id, or nothing: no extension is installed under it. */
type Attempt = { reply: BrowserReply } | { missing: true };

/** The extension needs a sign of life this often, or its worker may be stopped. */
const PREVIEW_PING_EVERY_MS = 20_000;

// the errors below go to the assistant, not to the screen
const NO_EXTENSION = "The Duck extension is not available."; // i18n-ignore

/** The page's `chrome.runtime`: missing on a page the extension does not accept, or without it. */
const runtime = () => (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;

const failed = (id: string, error: string): BrowserReply => ({ id, ok: false, error });

/** A message of the extension, if it is one of the shapes it sends. */
function readMessage(message: unknown): { type: string; frame?: BrowserFrame } | undefined {
  if (typeof message !== "object" || message === null) return undefined;
  const { type, tabId, mime, data } = message as Record<string, unknown>;
  if (typeof type !== "string") return undefined;
  if (type !== "frame") return { type };
  if (typeof mime !== "string" || !mime.startsWith("image/") || typeof data !== "string")
    return undefined;
  return { type, frame: { tabId: typeof tabId === "number" ? tabId : undefined, mime, data } };
}

/** "wait" and "attach" take as long as they are asked to; the extension's own work comes on top. */
function timeoutOf(request: BrowserCall) {
  const { action, seconds } = request as BrowserCall & { seconds?: unknown };
  const isLong = action === "wait" || action === "attach";
  const wait = isLong && typeof seconds === "number" ? seconds : 0;
  return REQUEST_TIMEOUT_MS + Math.max(0, wait) * 1000;
}

/**
 * The browser extension reached from a web page: `chrome.runtime.sendMessage` to an extension id, which Chrome allows
 * for the sites the extension's manifest lists.
 */
export function createExtensionBridge(extensionIds: readonly string[]): PlatformBrowser {
  /** The id that answered last: tried first from then on, so a request is not sent to the wrong one first. */
  let answeringId: string | undefined;

  const idsInOrder = () =>
    answeringId ? [answeringId, ...extensionIds.filter((id) => id !== answeringId)] : extensionIds;

  /** Sends the request to one id. It is `missing` only when the id has no extension; a timeout is an answer. */
  function sendTo(extensionId: string, request: BrowserCall, timeoutMs: number): Promise<Attempt> {
    return new Promise((resolve) => {
      const chromeRuntime = runtime();
      if (typeof chromeRuntime?.sendMessage !== "function") {
        resolve({ reply: failed(request.id, NO_EXTENSION) });
        return;
      }

      const timer = setTimeout(
        // i18n-ignore
        () => resolve({ reply: failed(request.id, "The browser did not answer in time.") }),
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
            settle({ reply: { ...(response as BrowserReply), id: request.id } });
          } else {
            settle({ reply: failed(request.id, "The extension sent no answer.") }); // i18n-ignore
          }
        });
      } catch (error) {
        settle({
          reply: failed(request.id, error instanceof Error ? error.message : NO_EXTENSION),
        });
      }
    });
  }

  /**
   * The ids are tried in turn, the one that answered last first, and only an id with no extension passes the
   * request on to the next: a slow answer does not, or a click could be done twice.
   */
  async function request<Reply extends BrowserReply = BrowserReply>(
    call: BrowserCall,
    options?: { timeoutMs?: number },
  ): Promise<Reply> {
    const timeoutMs = options?.timeoutMs ?? timeoutOf(call);
    for (const extensionId of idsInOrder()) {
      const attempt = await sendTo(extensionId, call, timeoutMs);
      if ("reply" in attempt) {
        answeringId = extensionId;
        return attempt.reply as Reply;
      }
    }

    answeringId = undefined;
    return failed(call.id, "The extension is not installed.") as Reply; // i18n-ignore
  }

  let pings = 0;

  async function status(): Promise<BrowserStatus> {
    pings += 1;
    const reply = await request(
      { id: `ping-${pings}`, action: "ping" },
      { timeoutMs: PING_TIMEOUT_MS },
    );
    return { connected: reply.ok, extensionId: reply.ok ? answeringId : undefined };
  }

  /** The page asks again on coming back to it: the extension may have been installed or switched on meanwhile. */
  function subscribe(callback: (status: BrowserStatus) => void): () => void {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void status().then(callback);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }

  /**
   * The extension sends its pictures over a port, much faster than asking for screenshots. The ids are tried in
   * turn: an id with no extension disconnects at once, and the next is tried.
   */
  function preview(tabId: number, handlers: BrowserPreviewHandlers): { close(): void } {
    const ids = idsInOrder();
    let isClosed = false;
    let current: ChromePort | undefined;
    let pinger: ReturnType<typeof setInterval> | undefined;

    function stopPinging() {
      if (pinger !== undefined) clearInterval(pinger);
      pinger = undefined;
    }

    function connect(index: number) {
      const chromeRuntime = runtime();
      if (isClosed) return;
      if (index >= ids.length || typeof chromeRuntime?.connect !== "function") {
        handlers.onFail();
        return;
      }

      let port: ChromePort;
      try {
        port = chromeRuntime.connect(ids[index], { name: "duck-preview" });
      } catch {
        connect(index + 1);
        return;
      }
      current = port;
      // heard from the extension: this id is the right one
      let hasHeard = false;

      port.onMessage.addListener((message) => {
        if (isClosed) return;
        const read = readMessage(message);
        if (!read) return;
        if (!hasHeard) {
          hasHeard = true;
          answeringId = ids[index];
        }
        if (read.frame) handlers.onFrame(read.frame);
        // the extension says it cannot stream this tab
        if (read.type === "error") {
          close();
          handlers.onFail();
        }
      });

      port.onDisconnect.addListener(() => {
        // reading it clears the runtime's error
        void runtime()?.lastError;
        stopPinging();
        if (isClosed) return;
        if (!hasHeard) connect(index + 1);
        else handlers.onEnd();
      });

      port.postMessage({ tabId });
      stopPinging();
      pinger = setInterval(() => port.postMessage({ type: "ping" }), PREVIEW_PING_EVERY_MS);
    }

    function close() {
      if (isClosed) return;
      isClosed = true;
      stopPinging();
      try {
        current?.postMessage({ type: "stop" });
        current?.disconnect();
      } catch {
        // already gone
      }
    }

    connect(0);
    return { close };
  }

  return { request, status, subscribe, preview };
}
