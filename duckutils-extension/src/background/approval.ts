// Asks the user, in a window of the extension that no web page can reach, before code runs on a page.
import { APPROVAL_DECIDE, APPROVAL_GET } from "../lib/protocol.ts";
import type { PendingScript } from "../lib/protocol.ts";

const PAGE = "src/approve/index.html";
// The web app gives up on a request after 30 s; this leaves time to do what was asked about.
const APPROVAL_MS = 20_000;

let current: { id: string; script: PendingScript; done: (allowed: boolean) => void } | undefined;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Only our approval window: content scripts have a web page as their url.
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(PAGE))) return;
  if (!current || request?.id !== current.id) return void sendResponse(undefined);
  if (request.type === APPROVAL_GET) sendResponse(current.script);
  if (request.type === APPROVAL_DECIDE) {
    current.done(request.allowed === true);
    sendResponse(true);
  }
});

/** Resolves true only when the user allows it; closing the window or waiting too long is a no. */
export async function approveScript(tab: { title: string; url: string }, code: string, question?: string) {
  if (current) throw new Error("Another request is waiting for the user's approval");
  const id = crypto.randomUUID();
  let windowId: number | undefined;
  let finish: (allowed: boolean) => void = () => {};
  const decision = new Promise<boolean>((resolve) => (finish = resolve));
  current = { id, done: finish, script: { ...tab, code, question, until: Date.now() + APPROVAL_MS } };
  const timer = setTimeout(() => finish(false), APPROVAL_MS);
  const onClosed = (closed: number) => closed === windowId && finish(false);
  chrome.windows.onRemoved.addListener(onClosed);
  try {
    const url = `${chrome.runtime.getURL(PAGE)}?id=${id}`;
    windowId = (await chrome.windows.create({ url, type: "popup", width: 560, height: 520, focused: true }))?.id;
    return await decision;
  } finally {
    current = undefined;
    clearTimeout(timer);
    chrome.windows.onRemoved.removeListener(onClosed);
    if (windowId !== undefined) await chrome.windows.remove(windowId).catch(() => {});
  }
}
