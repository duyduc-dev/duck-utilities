// Asks the user, in a window of the extension that no web page can reach, before code runs on a page.
import { APPROVAL_DECIDE, APPROVAL_GET, APPROVAL_HOLD } from "../lib/protocol.ts";
import type { Ask } from "../lib/ask.ts";
import type { PendingScript } from "../lib/protocol.ts";

const PAGE = "src/approve/index.html";
// The web app gives up on a request after 30 s; this leaves time to do what was asked about.
const APPROVAL_MS = 20_000;
// However long the countdown is held, it ends here.
const MOST_MS = 25_000;

interface Current {
  id: string;
  script: PendingScript;
  done: (allowed: boolean) => void;
  /** When it ends at the latest. */
  most: number;
  /** What was left when the countdown was held. */
  rest?: number;
  timer?: ReturnType<typeof setTimeout>;
}

let current: Current | undefined;

function runUntil(asked: Current, end: number) {
  clearTimeout(asked.timer);
  asked.timer = setTimeout(() => asked.done(false), end - Date.now());
}

function hold(asked: Current, held: boolean) {
  if (held === (asked.rest !== undefined)) return;
  if (held) {
    asked.rest = Math.max(0, asked.script.until - Date.now());
    runUntil(asked, asked.most);
  } else {
    asked.script.until = Math.min(Date.now() + asked.rest!, asked.most);
    asked.rest = undefined;
    runUntil(asked, asked.script.until);
  }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Only our approval window: content scripts have a web page as their url.
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(PAGE))) return;
  if (!current || request?.id !== current.id) return void sendResponse(undefined);
  if (request.type === APPROVAL_GET) sendResponse(current.script);
  if (request.type === APPROVAL_HOLD) {
    hold(current, request.held === true);
    sendResponse({ until: current.script.until });
  }
  if (request.type === APPROVAL_DECIDE) {
    current.done(request.allowed === true);
    sendResponse(true);
  }
});

/** Resolves true only when the user allows it; closing the window or waiting too long is a no. */
export async function approveScript(tab: { title: string; url: string }, code: string, ask?: Ask) {
  if (current) throw new Error("Another request is waiting for the user's approval");
  const id = crypto.randomUUID();
  let windowId: number | undefined;
  let finish: (allowed: boolean) => void = () => {};
  const decision = new Promise<boolean>((resolve) => (finish = resolve));
  const script = { title: tab.title, url: tab.url, code, ask, until: Date.now() + APPROVAL_MS };
  const asked: Current = { id, done: finish, script, most: Date.now() + MOST_MS };
  current = asked;
  runUntil(asked, script.until);
  const onClosed = (closed: number) => closed === windowId && finish(false);
  chrome.windows.onRemoved.addListener(onClosed);
  try {
    const url = `${chrome.runtime.getURL(PAGE)}?id=${id}`;
    windowId = (await chrome.windows.create({ url, type: "popup", width: 440, height: 420, focused: true }))?.id;
    return await decision;
  } finally {
    current = undefined;
    clearTimeout(asked.timer);
    chrome.windows.onRemoved.removeListener(onClosed);
    if (windowId !== undefined) await chrome.windows.remove(windowId).catch(() => {});
  }
}
