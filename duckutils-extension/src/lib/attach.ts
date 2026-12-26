// Getting the debugger onto a tab, past blank pages and other extensions' frames.


export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const message = (error: unknown) =>
  error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error);

const isWeb = (url: string | undefined) => /^https?:\/\//i.test(url ?? "");

// The address we opened a tab with, so a hijacked tab can be sent back to it.
export const opened = new Map<number, string>();

export const expectUrl = (tabId: number, url: string) => void opened.set(tabId, url);

/** True for a tab we opened ourselves; it may show a foreign page for a moment and is worth waiting for. */
export const isOurs = (tabId: number) => opened.has(tabId);

export const forget = (tabId: number) => void opened.delete(tabId);

const whose = (tab: chrome.tabs.Tab | undefined) => `url=${tab?.url || "(empty)"} pendingUrl=${tab?.pendingUrl || "(none)"}`;

// Polls until the tab shows an http(s) page that has finished loading, or the cap passes.
export async function waitForWeb(tabId: number, cap: number) {
  const end = Date.now() + cap;
  for (;;) {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab) throw new Error(`tab ${tabId} does not exist`);
    if (isWeb(tab.url) && !tab.pendingUrl?.startsWith("chrome") && tab.status === "complete") return tab;
    if (Date.now() >= end) return tab;
    await sleep(250);
  }
}

// A tab can briefly (or for good) show another extension's page, a chrome:// page or about:blank, and the
// debugger cannot attach there. Wait for a web page; if there is none, send the tab back to the address we opened.
async function readyTab(tabId: number) {
  let tab = await waitForWeb(tabId, 5000);
  if (!isWeb(tab.url)) {
    const url = opened.get(tabId);
    if (url) {
      await chrome.tabs.update(tabId, { url }).catch(() => {});
      tab = await waitForWeb(tabId, 8000);
    }
  }
  if (!isWeb(tab.url)) throw new AttachError(`tab ${tabId} is ${tab.url || tab.pendingUrl || "empty"}, not a web page (${whose(tab)})`);
  return tab;
}

export type Target = chrome.debugger.Debuggee;

async function tryAttach(tabId: number): Promise<Target> {
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
    return { tabId };
  } catch (error) {
    // Fall back to the page target itself, picked by its own http(s) url.
    const targets = await chrome.debugger.getTargets().catch(() => []);
    const page = targets.find((t) => t.tabId === tabId && t.type === "page" && isWeb(t.url));
    if (page) {
      try {
        await chrome.debugger.attach({ targetId: page.id }, "1.3");
        return { targetId: page.id };
      } catch {
        /* report the first error */
      }
    }
    throw error;
  }
}

export class AttachError extends Error {}

// Chrome refuses to debug a tab that holds another extension's frame (password managers and the like
// inject them, often inside a closed shadow root). Runs in each frame of the page.
const pageRemoveForeignFrames = () => {
  const strip = (root: Document | ShadowRoot) => {
    for (const element of root.querySelectorAll("*")) {
      // SVG and other non-HTML elements have no shadow root, and asking them for one throws
      if (!(element instanceof HTMLElement)) continue;
      const shadow = chrome.dom.openOrClosedShadowRoot(element);
      if (shadow) strip(shadow);
      if (!(element instanceof HTMLIFrameElement)) continue;
      // A frame can be sent to an extension page later, leaving src empty; it is then unreadable.
      if (element.src.startsWith("chrome-extension:") || (!/^https?:/.test(element.src) && !element.contentDocument)) {
        element.remove();
      }
    }
  };
  strip(document);
};

const removeForeignFrames = (tabId: number) =>
  chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: pageRemoveForeignFrames }).catch(() => {});

export async function attach(tabId: number): Promise<Target> {
  for (let attempt = 0; ; attempt++) {
    await readyTab(tabId);
    try {
      return await tryAttach(tabId);
    } catch (error) {
      if (/chrome-extension:\/\/ URL of different extension/.test(message(error))) await removeForeignFrames(tabId);
      if (attempt >= 3) {
        const tab = await chrome.tabs.get(tabId).catch(() => undefined);
        throw new AttachError(`Could not attach the debugger to tab ${tabId}: ${message(error)} (${whose(tab)})`);
      }
      await sleep(250 * (attempt + 1));
    }
  }
}
