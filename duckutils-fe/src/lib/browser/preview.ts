import { idsInOrder, rememberId, runtime, type ChromePort } from "./service.ts"; // with the extension: the tests run this file in Node

/** One picture of the tab, as the extension streams them. */
export interface PreviewFrame {
  tabId?: number;
  mime: string;
  /** base64 */
  data: string;
}

export interface PreviewHandlers {
  onFrame: (frame: PreviewFrame) => void;
  /** The extension cannot stream: it is not there, or it said so. Nothing more comes. */
  onFail: () => void;
  /** The connection ended by itself, as when the tab closes. Nothing more comes. */
  onEnd: () => void;
}

export interface PreviewPort {
  close: () => void;
}

/** The extension needs a sign of life this often, or its worker may be stopped. */
export const PING_EVERY_MS = 20_000;

/** A message of the extension, if it is one of the shapes it sends. */
function readMessage(message: unknown): { type: string; frame?: PreviewFrame } | undefined {
  if (typeof message !== "object" || message === null) return undefined;
  const { type, tabId, mime, data } = message as Record<string, unknown>;
  if (typeof type !== "string") return undefined;
  if (type !== "frame") return { type };
  if (typeof mime !== "string" || !mime.startsWith("image/") || typeof data !== "string") return undefined;
  return { type, frame: { tabId: typeof tabId === "number" ? tabId : undefined, mime, data } };
}

/**
 * Opens the live view of a tab: the extension sends its pictures over a port, much faster than asking for
 * screenshots. The ids are tried in turn, as for any request: an id with no extension disconnects at once,
 * and the next is tried. Nothing is kept here, and the pictures go to the card alone.
 */
export function openPreviewPort(tabId: number, handlers: PreviewHandlers): PreviewPort {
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
        rememberId(ids[index]);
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
    pinger = setInterval(() => port.postMessage({ type: "ping" }), PING_EVERY_MS);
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
