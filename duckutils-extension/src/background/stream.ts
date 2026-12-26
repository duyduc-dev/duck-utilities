// The live preview: the web page connects and the extension streams pictures of one tab to it. Chrome's
// screencast gives frames while the tab paints; a tab in the background may not, so it is captured instead.

import * as actions from "../lib/actions.ts";
import * as attach from "../lib/attach.ts";
import { isAllowedOrigin } from "../lib/config.ts";
import * as indicator from "../lib/indicator.ts";
import { PREVIEW_PORT } from "../lib/protocol.ts";
import type { PreviewEvent, PreviewMessage } from "../lib/protocol.ts";
import * as debuggers from "../lib/session.ts";
import { defaultTab, isWebUrl } from "./tabs.ts";

const SIDE = 900;
const QUALITY = 55;
const MIN_FRAME_MS = 140;
const POLL_MS = 330;
/** No screencast frame for this long: capture instead. */
const SILENT_MS = 700;
const IDLE_MS = 5 * 60_000;

interface Stream {
  tabId: number;
  ports: Set<chrome.runtime.Port>;
  closed: boolean;
  session?: { target: chrome.debugger.Debuggee; send: debuggers.Send };
  /** When the screencast last gave a frame; 0 if it never has. */
  castAt: number;
  sentAt: number;
  latest?: string;
  sent?: PreviewEvent;
  flush?: ReturnType<typeof setTimeout>;
  poll?: ReturnType<typeof setInterval>;
  polling: boolean;
}

const streams = new Map<number, Stream>();

/** True from the moment a page asks for the tab, before the debugger is attached. */
export const hasPreview = (tabId: number) => streams.has(tabId);

function post(port: chrome.runtime.Port, event: PreviewEvent) {
  try {
    port.postMessage(event);
  } catch {
    /* the page is gone; onDisconnect tidies up */
  }
}

// Width and height from the JPEG's frame header, which is near its start.
function jpegSize(data: string) {
  const bytes = atob(data.slice(0, 8192));
  const byte = (at: number) => bytes.charCodeAt(at);
  for (let at = 2; at + 8 < bytes.length; at += 2 + ((byte(at + 2) << 8) | byte(at + 3))) {
    if (byte(at + 1) >= 0xc0 && byte(at + 1) <= 0xc2) {
      return { h: (byte(at + 5) << 8) | byte(at + 6), w: (byte(at + 7) << 8) | byte(at + 8) };
    }
  }
  return { w: 0, h: 0 };
}

function flush(stream: Stream) {
  stream.flush = undefined;
  const data = stream.latest!;
  if (stream.closed || (stream.sent?.type === "frame" && stream.sent.data === data)) return;
  stream.sentAt = Date.now();
  stream.sent = { type: "frame", tabId: stream.tabId, mime: "image/jpeg", data, ...jpegSize(data), ts: stream.sentAt };
  for (const port of stream.ports) post(port, stream.sent);
}

// Keeps only the newest picture until it is time to send one, so frames are dropped, not queued.
function offer(stream: Stream, data: string) {
  // not while the overlay is out of the way of a click or of the model's screenshot
  if (indicator.isHidden(stream.tabId)) return;
  stream.latest = data;
  stream.flush ??= setTimeout(() => flush(stream), Math.max(0, stream.sentAt + MIN_FRAME_MS - Date.now()));
}

const cast = (stream: Stream) =>
  stream.session?.send("Page.startScreencast", { format: "jpeg", quality: QUALITY, maxWidth: SIDE, maxHeight: SIDE, everyNthFrame: 1 });

async function poll(stream: Stream) {
  if (stream.polling || !stream.session || Date.now() - stream.castAt < SILENT_MS) return;
  stream.polling = true;
  try {
    const tab = await chrome.tabs.get(stream.tabId);
    // A tab in front that the screencast has served is just not changing.
    if (!tab.active || !stream.castAt) offer(stream, await actions.picture(stream.session.send, SIDE, QUALITY));
  } catch {
    /* e.g. between two pages; the next turn tries again */
  } finally {
    stream.polling = false;
  }
}

function close(stream: Stream) {
  if (stream.closed) return;
  stream.closed = true;
  clearTimeout(stream.flush);
  clearInterval(stream.poll);
  streams.delete(stream.tabId);
  void stream.session?.send("Page.stopScreencast").catch(() => {});
  void debuggers.unwatch(stream.tabId);
}

function fail(stream: Stream, message: string) {
  for (const port of stream.ports) {
    post(port, { type: "error", message });
    port.disconnect();
  }
  stream.ports.clear();
  close(stream);
}

async function begin(stream: Stream) {
  try {
    const session = await debuggers.watch(stream.tabId, (reason) => fail(stream, reason));
    if (stream.closed) return; // its unwatch is already queued behind the watch
    stream.session = session;
    await session.send("Page.enable");
    await session.send("Page.setWebLifecycleState", { state: "active" }).catch(() => {});
    await cast(stream);
    stream.poll = setInterval(() => void poll(stream), POLL_MS);
  } catch (error) {
    fail(stream, error instanceof Error ? error.message : String(error));
  }
}

async function join(port: chrome.runtime.Port, wanted: unknown) {
  const own = port.sender?.tab?.id;
  if (wanted !== undefined && !Number.isInteger(wanted)) throw new Error("tabId must be a tab id");
  const tab = wanted === undefined ? await defaultTab(own) : await chrome.tabs.get(wanted as number).catch(() => undefined);
  if (!tab) throw new Error(wanted === undefined ? "No web page tab is open" : "That tab does not exist");
  if (tab.id === own) throw new Error("Cannot control the tab that sent the request");
  if (!isWebUrl(tab.url || tab.pendingUrl) && !attach.isOurs(tab.id!)) throw new Error("That tab is not a web page");

  let stream = streams.get(tab.id!);
  if (!stream) {
    stream = { tabId: tab.id!, ports: new Set(), closed: false, castAt: 0, sentAt: 0, polling: false };
    streams.set(tab.id!, stream);
    void begin(stream);
  }
  stream.ports.add(port);
  if (stream.sent) post(port, stream.sent);
  return stream;
}

function connect(port: chrome.runtime.Port) {
  if (port.name !== PREVIEW_PORT || !isAllowedOrigin(port.sender?.origin)) return port.disconnect();
  let joined: Promise<Stream | undefined> | undefined;
  let idle: ReturnType<typeof setTimeout>;

  const leave = () => {
    clearTimeout(idle);
    void joined?.then((stream) => {
      stream?.ports.delete(port);
      if (stream && !stream.ports.size) close(stream);
    });
  };
  const end = (message?: string) => {
    if (message) post(port, { type: "error", message });
    leave();
    port.disconnect(); // our own disconnect does not call onDisconnect
  };
  const wait = () => {
    clearTimeout(idle);
    idle = setTimeout(() => end("No message from the page for 5 minutes"), IDLE_MS);
  };

  wait();
  port.onDisconnect.addListener(leave);
  port.onMessage.addListener((message: PreviewMessage) => {
    wait();
    if (message?.type === "stop") return end();
    if (message?.type !== undefined || joined) return;
    joined = join(port, message?.tabId).catch((error: Error) => {
      end(error.message);
      return undefined;
    });
  });
}

export function listenForPreviews() {
  chrome.runtime.onConnectExternal.addListener(connect);

  chrome.debugger.onEvent.addListener((source, method, params: any) => {
    if (method !== "Page.screencastFrame") return;
    for (const stream of streams.values()) {
      const target = stream.session?.target;
      if (!target || (source.tabId !== stream.tabId && !(source.targetId && source.targetId === target.targetId))) continue;
      void stream.session!.send("Page.screencastFrameAck", { sessionId: params.sessionId }).catch(() => {});
      stream.castAt = Date.now();
      offer(stream, params.data);
    }
  });

  // a new page can end the screencast
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    const stream = streams.get(tabId);
    if (stream && change.status === "complete") void cast(stream)?.catch(() => {});
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    const stream = streams.get(tabId);
    if (stream) fail(stream, "The tab was closed");
  });
}
