import { useBrowserCaptures } from "@/hooks/useBrowserCaptures";
import { useBrowserMode } from "@/hooks/useBrowserMode";
import { BrowserMode } from "@/lib/browser/models";
import { loadCards, saveCard } from "@/lib/browser/cardStore";
import { openPreviewPort } from "@/lib/browser/preview";
import { askExtension } from "@/lib/browser/service";
import { shrinkImage } from "@/lib/browser/shrink";
import type { CaptureDeps } from "@/utilities/browserCapture";

/** What the live preview of the browser uses in the app: the extension, the user's mode and the store. */
export const browserCaptureDeps: CaptureDeps = {
  run: askExtension,
  isAuto: () => useBrowserMode.getState().mode !== BrowserMode.Manual,
  shrink: shrinkImage,
  openPort: openPreviewPort,
  cards: { save: saveCard, load: loadCards },
  store: {
    get: (messageId) => useBrowserCaptures.getState().captures[messageId],
    setInfo: (messageId, info) => useBrowserCaptures.getState().setInfo(messageId, info),
    setFrame: (messageId, frame) => useBrowserCaptures.getState().setFrame(messageId, frame),
    setThumbnail: (messageId, thumbnail) =>
      useBrowserCaptures.getState().setThumbnail(messageId, thumbnail),
    markGone: (messageId) => useBrowserCaptures.getState().markGone(messageId),
    restore: (entries) => useBrowserCaptures.getState().restore(entries),
  },
};
