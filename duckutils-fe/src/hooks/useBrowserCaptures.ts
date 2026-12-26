import { create } from "zustand";
import type { BrowserPageInfo, BrowserTab } from "@/lib/browser/models";

/** The messages that keep their large picture in memory; the older ones keep their small one. */
const MAX_FRAMES = 10;

export interface CaptureEntry {
  /** The tab the last browser step of the reply worked on. */
  tab: BrowserTab;
  /** What the extension said about the page; until it does, the tab's own title and address are used. */
  info?: BrowserPageInfo;
  /** The newest picture of the tab, as an image address; none until the first one comes. Only the newest is kept. */
  frame?: string;
  /** A small copy of the picture, for the card once the reply has ended; it is also what is saved for a reload. */
  thumbnail?: string;
  /** The tab was closed: nothing is captured any more, and the last picture stays. */
  gone: boolean;
}

interface BrowserCaptures {
  captures: Record<string, CaptureEntry>;
  /** A browser step worked on this tab; the picture of an earlier one stays until a new one comes. */
  noteTab: (messageId: string, tab: BrowserTab) => void;
  setInfo: (messageId: string, info: BrowserPageInfo) => void;
  setFrame: (messageId: string, frame: string) => void;
  setThumbnail: (messageId: string, thumbnail: string) => void;
  markGone: (messageId: string) => void;
  /** Cards read back from this browser's storage; a message that is already here keeps what it has. */
  restore: (entries: Record<string, CaptureEntry>) => void;
  /** Everything is forgotten, as when the user signs out. */
  reset: () => void;
}

/*
 * What the screenshots are kept in while the page is open. Nothing is uploaded, the model never sees them (so
 * they cost no tokens), and a new picture replaces the old. The small card of a finished reply is also saved
 * in this browser's IndexedDB (lib/browser/cardStore.ts), to show it again after a reload.
 */
/** Only the newest messages keep a large picture; a message with a small one loses its large one. */
function limitFrames(captures: Record<string, CaptureEntry>) {
  const keys = Object.keys(captures);
  const older = keys.slice(0, Math.max(0, keys.length - MAX_FRAMES));
  const next = { ...captures };
  for (const key of older) {
    if (next[key].thumbnail) next[key] = { ...next[key], frame: undefined };
  }
  return next;
}

export const useBrowserCaptures = create<BrowserCaptures>((set) => {
  /** Changes one entry; nothing happens for a message that is not kept. */
  const change = (messageId: string, update: (entry: CaptureEntry) => CaptureEntry) =>
    set((state) => {
      const entry = state.captures[messageId];
      if (!entry) return state;
      return { captures: { ...state.captures, [messageId]: update(entry) } };
    });

  return {
    captures: {},
    noteTab: (messageId, tab) =>
      set((state) => {
        const old = state.captures[messageId];
        const entry: CaptureEntry = { ...old, tab, gone: false };
        const { [messageId]: _removed, ...others } = state.captures;
        // the newest message goes last
        return { captures: limitFrames({ ...others, [messageId]: entry }) };
      }),
    setInfo: (messageId, info) => change(messageId, (entry) => ({ ...entry, info })),
    setFrame: (messageId, frame) => change(messageId, (entry) => ({ ...entry, frame })),
    setThumbnail: (messageId, thumbnail) => change(messageId, (entry) => ({ ...entry, thumbnail })),
    markGone: (messageId) => change(messageId, (entry) => ({ ...entry, gone: true })),
    restore: (entries) =>
      // the restored ones are the older: they go first, and what is here already is not touched
      set((state) => {
        const fresh = Object.fromEntries(
          Object.entries(entries).filter(([messageId]) => !state.captures[messageId]),
        );
        return { captures: { ...fresh, ...state.captures } };
      }),
    reset: () => set({ captures: {} }),
  };
});
