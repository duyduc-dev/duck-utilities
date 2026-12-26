import type {
  BrowserPageInfo,
  BrowserRequest,
  BrowserResult,
  BrowserTab,
  SavedBrowserCard,
} from "@/lib/browser/models";
import type { PreviewHandlers, PreviewPort } from "@/lib/browser/preview";

/** What the capture needs from the entry of a message. */
interface CaptureEntryView {
  tab: BrowserTab;
  info?: BrowserPageInfo;
  frame?: string;
  gone: boolean;
}

/** What capturing needs from outside, so it can be tried without a browser. */
export interface CaptureDeps {
  /** Hands the request to the extension; never rejects. */
  run: (request: BrowserRequest) => Promise<BrowserResult>;
  isAuto: () => boolean;
  /** A picture as a smaller JPEG, no wider than the given width, with a quality from 0 to 1. */
  shrink: (image: string, width: number, quality?: number) => Promise<string>;
  /** The cards kept in this browser for a reload; every call is best effort. */
  cards: {
    save: (card: SavedBrowserCard) => Promise<void>;
    load: (chatId: string) => Promise<SavedBrowserCard[]>;
  };
  /** Opens the stream of pictures of a tab. */
  openPort: (tabId: number, handlers: PreviewHandlers) => PreviewPort;
  /** Where the page that was worked on is kept. */
  store: {
    get: (messageId: string) => CaptureEntryView | undefined;
    setInfo: (messageId: string, info: BrowserPageInfo) => void;
    setFrame: (messageId: string, frame: string) => void;
    setThumbnail: (messageId: string, thumbnail: string) => void;
    markGone: (messageId: string) => void;
    restore: (entries: Record<string, RestoredEntry>) => void;
  };
}

/** A card read back from the browser's storage. */
interface RestoredEntry extends CaptureEntryView {
  thumbnail: string;
}

/** The picture kept when the extension is asked for screenshots, and for the large preview. */
export const FRAME_WIDTH = 960;
/** The small picture of the card once the reply has ended: what is saved for a reload, some 15 to 30 KB. */
export const THUMBNAIL_WIDTH = 320;
export const THUMBNAIL_QUALITY = 0.6;
/** The larger picture saved for the newest card of a chat. */
export const LARGE_WIDTH = 900;
/** The most it may be, as the length of its data URL: about 120 KB of image. */
const MAX_LARGE_LENGTH = 164_000;
/** Asking for screenshots: at most one this often. */
export const CAPTURE_EVERY_MS = 1500;
/** Asking for screenshots: a browser step that ended this recently still keeps them coming. */
export const AFTER_STEP_MS = 3000;
/** The title and icon of the page are read again this often while the stream runs. */
export const INFO_EVERY_MS = 3000;
/** Screenshots that fail this many times, before one works, mean the preview cannot be shown. */
const GIVE_UP_AFTER = 3;
/** A stream that sends no picture in this time is given up on: screenshots take over. */
const SILENCE_MS = 5000;
/** A stream that ended by itself is opened again no sooner than this. */
const REOPEN_MS = 1500;
/** How often the loop looks again. */
const TICK_MS = 300;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The address of a site as people say it: no "www."; empty when it is not an address. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Only the site's own icon is used, and only as a picture: never a script or a page. Else empty. */
export function iconOf(favIconUrl: string | undefined): string {
  if (!favIconUrl) return "";
  try {
    const { protocol } = new URL(favIconUrl);
    if (protocol === "https:" || protocol === "http:") return favIconUrl;
    return favIconUrl.startsWith("data:image/") ? favIconUrl : "";
  } catch {
    return "";
  }
}

/** What the card says about a page: what the extension told, else what the tab itself says. */
export function pageInfoOf(entry: { tab: BrowserTab; info?: BrowserPageInfo }): BrowserPageInfo {
  if (entry.info) return entry.info;
  const host = hostOf(entry.tab.url);
  return { host, title: entry.tab.title || host, iconUrl: "" };
}

/** Looks the tab up among the tabs, and keeps what is said about it. "gone": it is not there any more. */
async function lookUp(messageId: string, deps: CaptureDeps) {
  const entry = deps.store.get(messageId);
  if (!entry) return { outcome: "failed" as const };

  const tabs = await deps.run({ id: `${messageId}:capture-tabs`, action: "tabs", auto: deps.isAuto() });
  if (!tabs.ok) return { outcome: "failed" as const };

  const tab = tabs.tabs?.find((item) => item.id === entry.tab.id);
  if (!tab) return { outcome: "gone" as const };
  const host = hostOf(tab.url);
  if (!host) return { outcome: "failed" as const };

  deps.store.setInfo(messageId, { host, title: tab.title || host, iconUrl: iconOf(tab.favIconUrl) });
  return { outcome: "ok" as const, tab };
}

/**
 * One picture of the tab a message worked on, by asking for a screenshot: the way when the stream of
 * pictures cannot be had. The extension shapes it as a data URL in `image`, a JPEG for a preview and a PNG
 * otherwise: either is taken. It only looks, so it needs no approval in either mode. A failed try changes
 * nothing, so the last good picture stays; "gone" means the tab is not there any more.
 */
export async function grabFrame(messageId: string, deps: CaptureDeps): Promise<"ok" | "failed" | "gone"> {
  const found = await lookUp(messageId, deps);
  if (found.outcome !== "ok") return found.outcome;

  const shot = await deps.run({
    id: `${messageId}:capture-screenshot`,
    action: "screenshot",
    tabId: found.tab.id,
    // the live view: what DuckAI is doing stays in the picture, and it is a small JPEG; only this card asks
    preview: true,
    auto: deps.isAuto(),
  });
  if (!shot.ok || !shot.image?.startsWith("data:image/")) return "failed";

  try {
    deps.store.setFrame(messageId, await deps.shrink(shot.image, FRAME_WIDTH));
    return "ok";
  } catch {
    return "failed";
  }
}

/** The browser steps of a message that run now or ended a moment ago, to know when to ask for screenshots. */
const activity = new Map<string, { running: number; lastEndAt: number }>();

export function stepStarted(messageId: string) {
  const now = activity.get(messageId) ?? { running: 0, lastEndAt: 0 };
  activity.set(messageId, { ...now, running: now.running + 1 });
}

export function stepEnded(messageId: string) {
  const now = activity.get(messageId) ?? { running: 1, lastEndAt: 0 };
  activity.set(messageId, { running: Math.max(0, now.running - 1), lastEndAt: Date.now() });
}

/** The messages whose card is on screen: nothing is streamed or captured for one nobody sees. */
const viewers = new Map<string, number>();

/** A card of the message is on screen; the returned function says it is not any more. */
export function attachViewer(messageId: string) {
  viewers.set(messageId, (viewers.get(messageId) ?? 0) + 1);
  return () => {
    viewers.set(messageId, Math.max(0, (viewers.get(messageId) ?? 1) - 1));
  };
}

/** Messages whose preview could not be had by any way: their work is not hidden from the user. */
const unavailable = new Set<string>();

/**
 * Whether the user watches the work in the card, so the agent's tabs need not come to the front. It is
 * taken as so until the preview is known to fail, by the stream and by screenshots both.
 */
export const isPreviewing = (messageId: string) => !unavailable.has(messageId);

interface Loop {
  stopped: boolean;
  /** Settles when the loop has ended, with any picture it was taking. */
  done: Promise<void>;
  /** Closes the stream of pictures, if one is open. */
  closePort: () => void;
}

const loops = new Map<string, Loop>();

/**
 * Brings the pictures of the tab to the card while the reply is written. The stream of the extension is
 * used: its newest picture is drawn, at most once a frame, and none are queued. Where the stream cannot
 * be had (it fails to connect or reports an error), screenshots are asked for instead: at most one every
 * 1.5 s, one at a time, and only while a browser step of the message runs or ended less than 3 s ago.
 * It goes on until `finishCapture`, and does nothing while no card of the message is on screen.
 */
export function startLiveCapture(messageId: string, deps: CaptureDeps) {
  if (loops.has(messageId)) return;

  let port: PreviewPort | undefined;
  const loop: Loop = {
    stopped: false,
    done: Promise.resolve(),
    closePort: () => {
      port?.close();
      port = undefined;
    },
  };

  loop.done = (async () => {
    let portTabId: number | undefined;
    let isStreaming = true;
    let hasStreamed = false;
    let hasEverStreamed = false;
    let needsCheck = false;
    let failures = 0;
    let lastPollAt = 0;
    let lastInfoAt = 0;
    let openedAt = 0;

    // only the newest picture waits for the next frame of the screen
    let newest: string | undefined;
    const flush = () => {
      if (newest === undefined) return;
      deps.store.setFrame(messageId, newest);
      newest = undefined;
    };
    const schedule = globalThis.requestAnimationFrame
      ? (callback: () => void) => void globalThis.requestAnimationFrame(callback)
      : (callback: () => void) => void setTimeout(callback, 16);

    const openStream = (tabId: number) => {
      portTabId = tabId;
      openedAt = Date.now();
      hasStreamed = false;
      port = deps.openPort(tabId, {
        onFrame: (frame) => {
          if (frame.tabId !== undefined && frame.tabId !== portTabId) return;
          hasStreamed = true;
          hasEverStreamed = true;
          const isFirstSinceFlush = newest === undefined;
          newest = `data:${frame.mime};base64,${frame.data}`;
          if (isFirstSinceFlush) schedule(flush);
        },
        // it cannot stream: screenshots take over
        onFail: () => {
          port = undefined;
          portTabId = undefined;
          isStreaming = false;
        },
        // it ended by itself, as when the tab closes: look whether the tab is still there
        onEnd: () => {
          port = undefined;
          portTabId = undefined;
          needsCheck = true;
        },
      });
    };

    while (!loop.stopped) {
      const entry = deps.store.get(messageId);
      if (!(viewers.get(messageId) ?? 0) || !entry || entry.gone) {
        loop.closePort();
        portTabId = undefined;
        await wait(TICK_MS);
        continue;
      }

      if (needsCheck) {
        needsCheck = false;
        if ((await lookUp(messageId, deps)).outcome === "gone") {
          deps.store.markGone(messageId);
          continue;
        }
      }

      if (isStreaming) {
        if (portTabId !== entry.tab.id && Date.now() - openedAt >= REOPEN_MS) {
          loop.closePort();
          openStream(entry.tab.id);
        }
        // it connected and says nothing
        if (port && !hasStreamed && Date.now() - openedAt > SILENCE_MS) isStreaming = false;
        // the title and the icon change as the page does
        if (Date.now() - lastInfoAt >= INFO_EVERY_MS) {
          lastInfoAt = Date.now();
          if ((await lookUp(messageId, deps)).outcome === "gone") deps.store.markGone(messageId);
        }
        await wait(TICK_MS);
        continue;
      }

      loop.closePort();
      const steps = activity.get(messageId);
      const now = Date.now();
      const isWorking = !!steps && (steps.running > 0 || now - steps.lastEndAt < AFTER_STEP_MS);
      if (!isWorking || now - lastPollAt < CAPTURE_EVERY_MS) {
        await wait(TICK_MS);
        continue;
      }

      lastPollAt = now;
      const outcome = await grabFrame(messageId, deps);
      if (outcome === "gone") deps.store.markGone(messageId);
      if (outcome === "ok") failures = 0;
      if (outcome === "failed") {
        failures += 1;
        // neither the stream nor screenshots work: the work is not hidden from the user any more
        if (failures >= GIVE_UP_AFTER && !hasEverStreamed && !deps.store.get(messageId)?.frame) {
          unavailable.add(messageId);
        }
      }
    }
    flush();
  })();
  loops.set(messageId, loop);
}

/**
 * The reply has ended: the pictures stop and the stream is closed. A reply too short for one gets one now,
 * and the last picture is kept as a small copy for the compact card. That card is saved in this browser, to
 * be shown again after a reload; a larger picture goes with it when it fits (the newest card of a chat keeps it).
 */
export async function finishCapture(messageId: string, chatId: string, deps: CaptureDeps) {
  const loop = loops.get(messageId);
  if (loop) {
    loop.stopped = true;
    loop.closePort();
    await loop.done;
    loops.delete(messageId);
  }
  activity.delete(messageId);
  unavailable.delete(messageId);

  const entry = deps.store.get(messageId);
  if (!entry) return;
  if (!entry.frame && !entry.gone && (await grabFrame(messageId, deps)) === "gone") {
    deps.store.markGone(messageId);
  }

  const last = deps.store.get(messageId);
  const frame = last?.frame;
  if (!last || !frame) return;
  try {
    const thumbnail = await deps.shrink(frame, THUMBNAIL_WIDTH, THUMBNAIL_QUALITY);
    deps.store.setThumbnail(messageId, thumbnail);

    // a second picture, only if it stays small
    let large: string | undefined = await deps.shrink(frame, LARGE_WIDTH, 0.6);
    if (large.length > MAX_LARGE_LENGTH) large = await deps.shrink(frame, LARGE_WIDTH, 0.4);
    if (large.length > MAX_LARGE_LENGTH) large = undefined;

    const info = pageInfoOf(last);
    await deps.cards.save({
      messageId,
      chatId,
      savedAt: Date.now(),
      tabId: last.tab.id,
      url: last.tab.url,
      title: info.title,
      host: info.host,
      iconUrl: info.iconUrl,
      thumbnail,
      large,
    });
  } catch {
    // the card then shows the picture itself, and is not kept for a reload
  }
}

/**
 * Shows the saved cards of a chat again, after a reload. A card is not touched when its message already has
 * one. The tab is looked for once: where it is not there any more (or the extension does not answer), the
 * card is shown with its arrows off.
 */
export async function restoreCards(chatId: string, deps: CaptureDeps, isStale: () => boolean) {
  const saved = (await deps.cards.load(chatId)).filter((card) => !deps.store.get(card.messageId));
  if (saved.length === 0 || isStale()) return;

  const tabs = await deps.run({ id: `${chatId}:restore-tabs`, action: "tabs", auto: deps.isAuto() });
  const open = tabs.ok ? (tabs.tabs ?? []) : [];
  if (isStale()) return;

  const entries: Record<string, RestoredEntry> = {};
  for (const card of saved) {
    // the same tab, still on the same site: an id can be used again by another tab after a restart
    const isThere = open.some((tab) => tab.id === card.tabId && hostOf(tab.url) === card.host);
    entries[card.messageId] = {
      tab: { id: card.tabId, title: card.title, url: card.url },
      info: { host: card.host, title: card.title, iconUrl: card.iconUrl },
      frame: card.large,
      thumbnail: card.thumbnail,
      gone: !isThere,
    };
  }
  deps.store.restore(entries);
}

/** One fresh picture, for when the user opens the large preview of a finished reply. */
export async function refreshFrame(messageId: string, deps: CaptureDeps) {
  const entry = deps.store.get(messageId);
  if (!entry || entry.gone) return;
  if ((await grabFrame(messageId, deps)) === "gone") deps.store.markGone(messageId);
}

/** Brings the tab to the front, for the user's click on "Go to tab". */
export function goToTab(tabId: number, deps: Pick<CaptureDeps, "run" | "isAuto">) {
  return deps.run({ id: `goto-${tabId}`, action: "switch", tabId, auto: deps.isAuto() });
}
