// What DuckUtils can do to a tab. Each action attaches the debugger and detaches when done,
// so Chrome's "started debugging" banner is only there while something is happening.

import { READ_LIMIT } from "./protocol.ts";

type Send = (method: string, params?: Record<string, unknown>) => Promise<any>;

export interface PageElement {
  tag: string;
  label: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One action at a time per tab: a second attach while the first is running fails with
// "Another debugger is already attached", which is what overlapping list/read/click calls hit.
const queues = new Map<number, Promise<unknown>>();

function serial<T>(tabId: number, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(tabId) ?? Promise.resolve()).then(job, job);
  const tail = run.catch(() => {});
  queues.set(tabId, tail);
  void tail.then(() => queues.get(tabId) === tail && queues.delete(tabId));
  return run;
}

const message = (error: unknown) =>
  error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error);

const isWeb = (url: string | undefined) => /^https?:\/\//i.test(url ?? "");

// The address we opened a tab with, so a hijacked tab can be sent back to it.
const opened = new Map<number, string>();
export const expectUrl = (tabId: number, url: string) => void opened.set(tabId, url);
/** True for a tab we opened ourselves; it may show a foreign page for a moment and is worth waiting for. */
export const isOurs = (tabId: number) => opened.has(tabId);
export const forget = (tabId: number) => void opened.delete(tabId);

const whose = (tab: chrome.tabs.Tab | undefined) => `url=${tab?.url || "(empty)"} pendingUrl=${tab?.pendingUrl || "(none)"}`;

// Polls until the tab shows an http(s) page that has finished loading, or the cap passes.
async function waitForWeb(tabId: number, cap: number) {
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

type Target = chrome.debugger.Debuggee;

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

class AttachError extends Error {}

async function attach(tabId: number): Promise<Target> {
  for (let attempt = 0; ; attempt++) {
    await readyTab(tabId);
    try {
      return await tryAttach(tabId);
    } catch (error) {
      if (attempt >= 3) {
        const tab = await chrome.tabs.get(tabId).catch(() => undefined);
        throw new AttachError(`Could not attach the debugger to tab ${tabId}: ${message(error)} (${whose(tab)})`);
      }
      await sleep(250 * (attempt + 1));
    }
  }
}

function withDebugger<T>(tabId: number, work: (send: Send) => Promise<T>) {
  return serial(tabId, async () => {
    const target = await attach(tabId);
    try {
      const send: Send = (method, params) => chrome.debugger.sendCommand(target, method, params);
      // Background tabs are throttled and report nothing visible; make the page think it has focus.
      await send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      return await work(send);
    } finally {
      await chrome.debugger.detach(target).catch(() => {});
    }
  });
}

async function evaluate(send: Send, expression: string) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

// Resolves once the page has been quiet (no DOM changes) for QUIET ms, or after CAP ms. SPAs such as
// LinkedIn keep rendering after "load", so list/read/click wait for this before touching the page.
const settleScript = (quiet: number, cap: number) => `new Promise((resolve) => {
  let timer;
  const finish = () => { observer.disconnect(); clearTimeout(timer); clearTimeout(hard); resolve(true); };
  const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(finish, ${quiet}); });
  const start = () => {
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    timer = setTimeout(finish, ${quiet});
  };
  const hard = setTimeout(finish, ${cap});
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
})`;

// The page may navigate while we wait (context destroyed); that is not an error, we just give it time.
async function settle(send: Send, quiet = 500, cap = 4000) {
  try {
    await send("Runtime.evaluate", { expression: settleScript(quiet, cap), awaitPromise: true, returnByValue: true });
  } catch {
    await sleep(800);
  }
}

// The two functions below are sent to the page as source text, so they use nothing from this file.
// Field values are not read, so typed passwords stay in the page.
const FIND_ELEMENTS = `(() => {
  const selector = "a[href], button, input:not([type=hidden]), textarea, select, [role=button], [contenteditable=true]";
  const elements = [...document.querySelectorAll(selector)]
    .filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .slice(0, 100);
  window.__duckElements = elements;
  return elements.map((element) => {
    const buttonValue = element.tagName === "INPUT" && ["button", "submit"].includes(element.type) ? element.value : "";
    const label = element.getAttribute("aria-label") || element.innerText || buttonValue || element.placeholder || element.name || "";
    return { tag: element.tagName.toLowerCase(), label: label.trim().replace(/\\s+/g, " ").slice(0, 60) };
  });
})()`;

const elementCentre = (index: number) => `(() => {
  const element = window.__duckElements?.[${index}];
  if (!element?.isConnected) return null;
  element.scrollIntoView({ block: "center", inline: "center" });
  const box = element.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;

async function clickElement(send: Send, index: number) {
  const point = await evaluate(send, elementCentre(index));
  if (!point) throw new Error('That element is gone. Send "list" again.');
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
}

// Fallback when the debugger cannot attach (for example another extension owns the tab's page):
// run small functions in the page with chrome.scripting instead. The functions are serialized by
// Chrome, so they use nothing from this file.
async function inPage<A extends unknown[], R>(tabId: number, func: (...args: A) => R | Promise<R>, args: A) {
  const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  if (!frame) throw new Error("The page did not answer");
  return frame.result as Awaited<R>;
}

const pageSettle = (quiet: number, cap: number) =>
  new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const finish = () => {
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(hard);
      resolve();
    };
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(finish, quiet);
    });
    const hard = setTimeout(finish, cap);
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    timer = setTimeout(finish, quiet);
  });

const pageList = (): { tag: string; label: string }[] => {
  const selector = "a[href], button, input:not([type=hidden]), textarea, select, [role=button], [contenteditable=true]";
  const elements = [...document.querySelectorAll<HTMLElement>(selector)]
    .filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .slice(0, 100);
  (window as any).__duckElements = elements;
  return elements.map((element) => {
    const input = element as HTMLInputElement;
    const buttonValue = element.tagName === "INPUT" && ["button", "submit"].includes(input.type) ? input.value : "";
    const label = element.getAttribute("aria-label") || element.innerText || buttonValue || input.placeholder || input.name || "";
    return { tag: element.tagName.toLowerCase(), label: label.trim().replace(/\s+/g, " ").slice(0, 60) };
  });
};

const pageAct = (index: number, text: string | null): boolean => {
  const element = (window as any).__duckElements?.[index] as HTMLElement | undefined;
  if (!element?.isConnected) return false;
  element.scrollIntoView({ block: "center", inline: "center" });
  if (text === null) {
    element.click();
    return true;
  }
  element.focus();
  const field = element as HTMLInputElement;
  if (element.isContentEditable) {
    document.execCommand("insertText", false, text);
  } else {
    // The native setter keeps React-style controlled inputs in step.
    const proto = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, field.value + text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
  return true;
};

const GONE = 'That element is gone. Send "list" again.';

const scripting = {
  async list(tabId: number) {
    await waitForWeb(tabId, 5000);
    await inPage(tabId, pageSettle, [500, 4000]);
    return inPage(tabId, pageList, []);
  },
  async read(tabId: number) {
    await waitForWeb(tabId, 5000);
    await inPage(tabId, pageSettle, [500, 4000]);
    return inPage(tabId, (limit: number) => (document.body?.innerText ?? "").slice(0, limit), [READ_LIMIT]);
  },
  async act(tabId: number, index: number, text: string | null) {
    if (!(await inPage(tabId, pageAct, [index, text]))) throw new Error(GONE);
    await sleep(300);
    await inPage(tabId, pageSettle, [600, 3000]).catch(() => sleep(800));
  },
};

/** Which path served the last action: "debugger" or "scripting". Also logged. */
export let lastPath: "debugger" | "scripting" = "debugger";

async function withFallback<T>(name: string, debuggerPath: () => Promise<T>, scriptingPath: () => Promise<T>) {
  try {
    const value = await debuggerPath();
    lastPath = "debugger";
    return value;
  } catch (error) {
    if (!(error instanceof AttachError)) throw error;
    console.warn(`DuckUtils ${name}: debugger unavailable (${error.message}); using scripting`);
    try {
      const value = await scriptingPath();
      lastPath = "scripting";
      console.info(`DuckUtils ${name}: served via scripting`);
      return value;
    } catch (second) {
      throw new Error(`${error.message}; scripting fallback also failed: ${message(second)}`);
    }
  }
}

export const screenshot = (tabId: number) =>
  withDebugger<string>(tabId, async (send) => (await send("Page.captureScreenshot", { format: "png" })).data);

export const list = (tabId: number) =>
  withFallback(
    "list",
    () =>
      withDebugger<PageElement[]>(tabId, async (send) => {
        await settle(send);
        return evaluate(send, FIND_ELEMENTS);
      }),
    () => serial(tabId, () => scripting.list(tabId)),
  );

// Returns after the page has had a moment to react, so the next "list" sees the new page.
export const click = (tabId: number, index: number) =>
  withFallback(
    "click",
    () =>
      withDebugger(tabId, async (send) => {
        await clickElement(send, index);
        await sleep(300);
        await settle(send, 600, 3000);
      }),
    () => serial(tabId, () => scripting.act(tabId, index, null)),
  );

export const type = (tabId: number, index: number, text: string) =>
  withFallback(
    "type",
    () =>
      withDebugger(tabId, async (send) => {
        await clickElement(send, index);
        await send("Input.insertText", { text });
        await settle(send, 300, 1500);
      }),
    () => serial(tabId, () => scripting.act(tabId, index, text)),
  );

// Visible text of the page. Input values are not part of innerText, so passwords stay in the page.
export const read = (tabId: number) =>
  withFallback(
    "read",
    () =>
      withDebugger<string>(tabId, async (send) => {
        await settle(send);
        return evaluate(send, `(document.body?.innerText ?? "").slice(0, ${READ_LIMIT})`);
      }),
    () => serial(tabId, () => scripting.read(tabId)),
  );
