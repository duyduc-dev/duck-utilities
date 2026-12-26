import { getPlatform } from "@duckutils/platform/registry";
import type { BrowserFrame } from "@duckutils/platform/models";

/** One picture of the tab, as the extension streams them. */
type PreviewFrame = BrowserFrame;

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

/**
 * Opens the live view of a tab, where the platform can stream it. Where it cannot, it says so at once (after this
 * returns, so the caller has the port by then) and screenshots take over.
 */
export function openPreviewPort(tabId: number, handlers: PreviewHandlers): PreviewPort {
  const preview = getPlatform().browser?.preview;
  if (!preview) {
    queueMicrotask(handlers.onFail);
    return { close: () => {} };
  }
  return preview(tabId, handlers);
}
