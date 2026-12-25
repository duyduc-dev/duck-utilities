// What DuckAI can do to a tab. Each action attaches the debugger and detaches when done,
// so Chrome's "started debugging" banner is only there while something is happening.

import { isAllowedOrigin } from "./config.ts";
import { askOnPage, dismissOnPage } from "./confirm.ts";
import * as indicator from "./indicator.ts";
import { READ_LIMIT } from "./protocol.ts";
import type { ElementFacts } from "./risk.ts";

type Send = (method: string, params?: Record<string, unknown>) => Promise<any>;

export interface PageElement {
  tag: string;
  label: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One action at a time per tab: a second attach while the first is running fails with
// "Another debugger is already attached", which is what overlapping list/read/click calls hit.
const queues = new Map<number, Promise<unknown>>();

// Tabs the user pressed "Stop" on, and until when actions there are refused.
const stopped = new Map<number, number>();
const STOP_MS = 60_000;

function checkStopped(tabId: number) {
  if ((stopped.get(tabId) ?? 0) > Date.now()) throw new Error("The user pressed Stop on this tab. Do not retry.");
}

// The debugger sessions of running actions, so "Stop" can cut them off.
const running = new Map<number, chrome.debugger.Debuggee>();

/** Brings the chat's tab to the front. */
async function openChat() {
  const tabs = await chrome.tabs.query({});
  const chat = tabs.find((tab) => URL.canParse(tab.url ?? "") && isAllowedOrigin(new URL(tab.url!).origin));
  if (!chat) return;
  await chrome.tabs.update(chat.id!, { active: true });
  await chrome.windows.update(chat.windowId, { focused: true });
}

chrome.runtime.onMessage.addListener((request, sender) => {
  const tabId = sender.tab?.id;
  if (sender.id !== chrome.runtime.id || tabId === undefined) return;
  if (request?.type === indicator.OPEN_CHAT_MESSAGE) void openChat();
  if (request?.type !== indicator.STOP_MESSAGE) return;
  stopped.set(tabId, Date.now() + STOP_MS);
  void dismissOnPage(tabId);
  const target = running.get(tabId);
  if (target) void chrome.debugger.detach(target).catch(() => {});
  void release(tabId);
  void indicator.clear(tabId);
});

function serial<T>(tabId: number, label: string, job: () => Promise<T>): Promise<T> {
  const shown = async () => {
    checkStopped(tabId);
    await indicator.start(tabId, label);
    try {
      return await job();
    } finally {
      indicator.stop(tabId);
      checkStopped(tabId); // an action cut off by "Stop" reports that, not the debugger's error
    }
  };
  const run = (queues.get(tabId) ?? Promise.resolve()).then(shown, shown);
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

// Chrome refuses to debug a tab that holds another extension's frame (password managers and the like
// inject them, often inside a closed shadow root). Runs in each frame of the page.
const pageRemoveForeignFrames = () => {
  const strip = (root: Document | ShadowRoot) => {
    for (const element of root.querySelectorAll<HTMLElement>("*")) {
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

async function attach(tabId: number): Promise<Target> {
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

// Tabs held attached by "attach": actions reuse the session and leave it in place.
const holds = new Map<number, { target: Target; timer: ReturnType<typeof setTimeout> }>();

async function release(tabId: number) {
  const held = holds.get(tabId);
  if (!held) return false;
  holds.delete(tabId);
  clearTimeout(held.timer);
  indicator.held(tabId, undefined);
  indicator.stop(tabId);
  await chrome.debugger.detach(held.target).catch(() => {});
  return true;
}

// The user pressed "Cancel" on the banner, opened DevTools, or the tab closed.
chrome.debugger.onDetach.addListener((source) => {
  for (const [tabId, { target, timer }] of holds) {
    if (source.tabId !== tabId && !(source.targetId && source.targetId === target.targetId)) continue;
    clearTimeout(timer);
    holds.delete(tabId);
    indicator.held(tabId, undefined);
    indicator.stop(tabId);
  }
});

/** Keeps the debugger on the tab for `seconds`, then releases it. Returns at once; again = new end time. */
export const hold = (tabId: number, seconds: number) =>
  serial(tabId, "Debugging", async () => {
    const held = holds.get(tabId);
    clearTimeout(held?.timer);
    const target = held?.target ?? (await attach(tabId));
    const timer = setTimeout(() => void serial(tabId, "Detaching", () => release(tabId)), seconds * 1000);
    holds.set(tabId, { target, timer });
    if (!held) await indicator.start(tabId, "Debugging");
    indicator.held(tabId, Date.now() + seconds * 1000);
  });

/** Ends a hold early; false when the tab was not held. */
export const unhold = (tabId: number) => serial(tabId, "Detaching", () => release(tabId));

function withDebugger<T>(tabId: number, label: string, work: (send: Send) => Promise<T>) {
  return serial(tabId, label, async () => {
    const held = holds.get(tabId);
    const target = held?.target ?? (await attach(tabId));
    running.set(tabId, target);
    try {
      const send: Send = (method, params) => chrome.debugger.sendCommand(target, method, params);
      // Background tabs are throttled and report nothing visible; make the page think it has focus.
      await send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      return await work(send);
    } finally {
      running.delete(tabId);
      if (!holds.has(tabId)) await chrome.debugger.detach(target).catch(() => {});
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

// Sent to the page: brings the element into view and says where it is and what it is called.
const pagePoint = (index: number) => {
  const element = (window as any).__duckElements?.[index] as HTMLElement | undefined;
  if (!element?.isConnected) return null;
  element.scrollIntoView({ block: "center", inline: "center" });
  const box = element.getBoundingClientRect();
  const name = (element.getAttribute("aria-label") || element.innerText || "").trim().replace(/\s+/g, " ").slice(0, 40);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, name };
};

const GONE = 'That element is gone. Send "list" again.';

async function show(tabId: number, spot: NonNullable<ReturnType<typeof pagePoint>>, verb: string) {
  await indicator.point(tabId, spot.x, spot.y, spot.name ? `${verb} “${spot.name}”` : `${verb}…`);
  await indicator.ripple(tabId);
}

async function clickElement(tabId: number, send: Send, index: number, verb: string) {
  const spot: ReturnType<typeof pagePoint> = await evaluate(send, `(${pagePoint})(${index})`);
  if (!spot) throw new Error(GONE);
  await show(tabId, spot, verb);
  const { x, y } = spot;
  // The banner sits above the page, so it is out of the way while the mouse clicks.
  await indicator.without(tabId, async () => {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    }
  });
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

// Sent to the page (as source text by the debugger path, by chrome.scripting otherwise), so it uses
// nothing from this file. Field values are not read, so typed passwords stay in the page.
// With a query it keeps only matching elements, best match first; "click" counts in the returned list.
const pageList = (query: string): { tag: string; label: string }[] => {
  const selector = "a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=menuitem], [role=tab], [contenteditable=true]";
  const wanted = query.trim().toLowerCase();
  const found = [...document.querySelectorAll<HTMLElement>(selector)]
    .filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .map((element) => {
      const input = element as HTMLInputElement;
      const buttonValue = element.tagName === "INPUT" && ["button", "submit"].includes(input.type) ? input.value : "";
      const label = element.getAttribute("aria-label") || element.innerText || buttonValue || input.placeholder || input.name || "";
      const clean = label.trim().replace(/\s+/g, " ");
      const lower = clean.toLowerCase();
      const rank = !wanted ? 0 : lower === wanted ? 0 : lower.startsWith(wanted) ? 1 : lower.includes(wanted) ? 2 : -1;
      return { element, rank, tag: element.tagName.toLowerCase(), label: clean.slice(0, 60) };
    })
    .filter((item) => item.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 100);
  (window as any).__duckElements = found.map((item) => item.element);
  return found.map(({ tag, label }) => ({ tag, label }));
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

const scripting = {
  async list(tabId: number, query: string) {
    await waitForWeb(tabId, 5000);
    await inPage(tabId, pageSettle, [500, 4000]);
    return inPage(tabId, pageList, [query]);
  },
  async read(tabId: number) {
    await waitForWeb(tabId, 5000);
    await inPage(tabId, pageSettle, [500, 4000]);
    return inPage(tabId, (limit: number) => (document.body?.innerText ?? "").slice(0, limit), [READ_LIMIT]);
  },
  async act(tabId: number, index: number, text: string | null) {
    const spot = await inPage(tabId, pagePoint, [index]);
    if (spot) await show(tabId, spot, text === null ? "Clicking" : "Typing in");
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
    console.warn(`DuckAI ${name}: debugger unavailable (${error.message}); using scripting`);
    try {
      const value = await scriptingPath();
      lastPath = "scripting";
      console.info(`DuckAI ${name}: served via scripting`);
      return value;
    } catch (second) {
      throw new Error(`${error.message}; scripting fallback also failed: ${message(second)}`);
    }
  }
}

export const screenshot = (tabId: number) =>
  withDebugger<string>(tabId, "Taking a screenshot", (send) =>
    indicator.without(tabId, async () => (await send("Page.captureScreenshot", { format: "png" })).data),
  );

const listing = (query: string) => (query ? `Looking for “${query.slice(0, 40)}”` : "Looking at the page");

export const list = (tabId: number, query = "") =>
  withFallback(
    "list",
    () =>
      withDebugger<PageElement[]>(tabId, listing(query), async (send) => {
        await settle(send);
        return evaluate(send, `(${pageList})(${JSON.stringify(query)})`) as Promise<PageElement[]>;
      }),
    () => serial(tabId, listing(query), () => scripting.list(tabId, query)),
  );

// Returns after the page has had a moment to react, so the next "list" sees the new page.
export const click = (tabId: number, index: number) =>
  withFallback(
    "click",
    () =>
      withDebugger(tabId, "Clicking", async (send) => {
        await clickElement(tabId, send, index, "Clicking");
        await sleep(300);
        await settle(send, 600, 3000);
      }),
    () => serial(tabId, "Clicking", () => scripting.act(tabId, index, null)),
  );

export const type = (tabId: number, index: number, text: string) =>
  withFallback(
    "type",
    () =>
      withDebugger(tabId, "Typing", async (send) => {
        await clickElement(tabId, send, index, "Typing in");
        await send("Input.insertText", { text });
        await settle(send, 300, 1500);
      }),
    () => serial(tabId, "Typing", () => scripting.act(tabId, index, text)),
  );

// Visible text of the page. Input values are not part of innerText, so passwords stay in the page.
export const read = (tabId: number) =>
  withFallback(
    "read",
    () =>
      withDebugger<string>(tabId, "Reading the page", async (send) => {
        await settle(send);
        return evaluate(send, `(document.body?.innerText ?? "").slice(0, ${READ_LIMIT})`);
      }),
    () => serial(tabId, "Reading the page", () => scripting.read(tabId)),
  );

const NAVIGATE_CAP_MS = 15000;

/** Waits until the tab has finished loading and the page has stopped changing. */
export async function waitForPage(tabId: number) {
  await waitForWeb(tabId, NAVIGATE_CAP_MS);
  // Best effort: a page scripts cannot run in is still loaded.
  await inPage(tabId, pageSettle, [600, 4000]).catch(() => {});
}

export const navigate = (tabId: number, url: string) =>
  serial(tabId, `Opening ${new URL(url).hostname}`, async () => {
    // Remember the address only while loading, so the user's own tab is not sent back to it later.
    const ours = opened.has(tabId);
    expectUrl(tabId, url);
    try {
      await chrome.tabs.update(tabId, { url });
      await sleep(500); // until Chrome reports the tab as loading
      await waitForPage(tabId);
    } finally {
      if (!ours) opened.delete(tabId);
    }
  });

export const back = (tabId: number) =>
  serial(tabId, "Going back", async () => {
    await chrome.tabs.goBack(tabId).catch(() => {
      throw new Error("There is no page to go back to");
    });
    opened.delete(tabId); // otherwise a recovery could send the tab forward again
    await sleep(500);
    await waitForPage(tabId);
  });

export type ScrollDirection = "up" | "down" | "top" | "bottom";

// Scrolls the window, or the largest scrollable box when the window itself does not scroll.
const pageScroll = (direction: ScrollDirection): string => {
  const root = document.scrollingElement ?? document.documentElement;
  const scrolls = (element: Element) =>
    element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY);
  const box =
    root.scrollHeight > root.clientHeight + 1
      ? root
      : [...document.querySelectorAll("*")].filter(scrolls).sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
  if (!box) return "The page does not scroll";
  const page = box.clientHeight * 0.8;
  const top = direction === "top" ? 0 : direction === "bottom" ? box.scrollHeight : box.scrollTop + (direction === "up" ? -page : page);
  box.scrollTo({ top, behavior: "instant" });
  return `Scrolled ${direction}: ${Math.round(box.scrollTop + box.clientHeight)} of ${box.scrollHeight} px`;
};

export const scroll = (tabId: number, direction: ScrollDirection) =>
  serial(tabId, `Scrolling ${direction}`, async () => {
    await waitForWeb(tabId, 5000);
    const status = await inPage(tabId, pageScroll, [direction]);
    await inPage(tabId, pageSettle, [500, 3000]).catch(() => {});
    return status;
  });

const KEYS: Record<string, { code: number; text?: string; key?: string }> = {
  Enter: { code: 13, text: "\r" },
  Escape: { code: 27 },
  Tab: { code: 9 },
  Backspace: { code: 8 },
  Delete: { code: 46 },
  Space: { code: 32, text: " ", key: " " },
  ArrowUp: { code: 38 },
  ArrowDown: { code: 40 },
  ArrowLeft: { code: 37 },
  ArrowRight: { code: 39 },
  PageUp: { code: 33 },
  PageDown: { code: 34 },
  Home: { code: 36 },
  End: { code: 35 },
};

export const KEY_NAMES = Object.keys(KEYS);

/** Presses one key on the focused element. Debugger only: a scripted key event does nothing in a page. */
export const press = (tabId: number, name: string) =>
  withDebugger(tabId, `Pressing ${name}`, async (send) => {
    const { code, text, key = name } = KEYS[name]!;
    const event = { key, code: name, windowsVirtualKeyCode: code };
    await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, text });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    await sleep(300);
    await settle(send, 600, 3000);
  });

/** Puts the mouse over an element, for menus that open on hover. */
export const hover = (tabId: number, index: number) =>
  withDebugger(tabId, "Hovering", async (send) => {
    const spot: ReturnType<typeof pagePoint> = await evaluate(send, `(${pagePoint})(${index})`);
    if (!spot) throw new Error(GONE);
    await show(tabId, spot, "Hovering over");
    await indicator.without(tabId, () => send("Input.dispatchMouseEvent", { type: "mouseMoved", x: spot.x, y: spot.y }));
    await settle(send, 400, 2000);
  });

// Sent to the page. Returns the chosen option's label, or the reason it could not choose.
const pageSelect = (index: number, wanted: string): { chosen?: string; error?: string } => {
  const element = (window as any).__duckElements?.[index] as HTMLSelectElement | undefined;
  if (!element?.isConnected) return { error: 'That element is gone. Send "list" again.' };
  if (element.tagName !== "SELECT") return { error: "That element is not a dropdown; click it and pick from the list" };
  const text = wanted.trim().toLowerCase();
  const options = [...element.options];
  const option = options.find((item) => item.label.trim().toLowerCase() === text || item.value.toLowerCase() === text);
  if (!option || option.disabled) return { error: `No such option. Options: ${options.map((item) => item.label.trim()).slice(0, 50).join(", ")}` };
  element.value = option.value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  return { chosen: option.label.trim() };
};

export async function select(tabId: number, index: number, option: string) {
  const label = `Choosing “${option.slice(0, 40)}”`;
  const { chosen, error } = await withFallback(
    "select",
    () =>
      withDebugger<ReturnType<typeof pageSelect>>(tabId, label, async (send) => {
        const result = await evaluate(send, `(${pageSelect})(${index}, ${JSON.stringify(option)})`);
        await settle(send, 400, 2000);
        return result;
      }),
    () => serial(tabId, label, () => inPage(tabId, pageSelect, [index, option])),
  );
  if (error) throw new Error(error);
  return `Chose ${chosen}`;
}

const RUN_MS = 7000;

/**
 * Runs JavaScript in the page and returns its value as JSON. The caller has the user's approval for
 * exactly this code on `url`; a tab that has moved on since is refused. Debugger only.
 */
// __STORE_BUILD__ itself, not CAN_RUN: it is replaced before bundling, so the code is not in the store build.
export const runScript = (tabId: number, url: string, code: string): Promise<string> =>
  __STORE_BUILD__ ? Promise.reject(new Error("Unknown action")) : withDebugger<string>(tabId, "Running code you approved", async (send) => {
    if ((await evaluate(send, "location.href")) !== url) throw new Error("The page changed after the approval; ask again");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { result, exceptionDetails } = await Promise.race([
      send("Runtime.evaluate", { expression: code, returnByValue: true, awaitPromise: true, replMode: true, timeout: RUN_MS }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`The code did not finish in ${RUN_MS / 1000} s`)), RUN_MS);
      }),
    ]).finally(() => clearTimeout(timer));
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return (JSON.stringify(result.value) ?? "undefined").slice(0, READ_LIMIT);
  });

/** Asks on the page. It holds the tab's queue, so DuckAI cannot press or click its own question. */
export const confirm = (tabId: number, question: string, detail: string, ms: number, cancelled = () => false) =>
  serial(tabId, "Waiting for you", async () => (cancelled() ? "unanswered" : askOnPage(tabId, question, detail, ms)));

export const dismiss = (tabId: number) => dismissOnPage(tabId);

// Sent to the page: what an element of the last list is, to judge the risk and to name it to the user.
const pageDescribe = (index: number): ElementFacts | null => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement | undefined;
  if (!element?.isConnected) return null;
  const buttonValue = element.tagName === "INPUT" && ["button", "submit"].includes(element.type) ? element.value : "";
  const name = (element.getAttribute("aria-label") || element.innerText || buttonValue || element.placeholder || element.name || element.title || "")
    .trim()
    .replace(/\s+/g, " ");
  const autocomplete = element.getAttribute("autocomplete") ?? "";
  return {
    name: name.slice(0, 120),
    secret: element.type === "password" || /password|cc-|one-time-code/.test(autocomplete),
    submits: !!element.form && element.type === "submit" && !element.closest("[role=search]") && !element.form.querySelector("input[type=search]"),
  };
};

/** Whether Enter or Space would act in a search box only. */
const pageInSearch = () => !!document.activeElement?.matches("input[type=search], [role=search] input, [role=searchbox]");

export async function describe(tabId: number, index: number) {
  const facts = await withFallback(
    "describe",
    () => withDebugger<ElementFacts | null>(tabId, "Checking", (send) => evaluate(send, `(${pageDescribe})(${index})`)),
    () => serial(tabId, "Checking", () => inPage(tabId, pageDescribe, [index])),
  );
  if (!facts) throw new Error(GONE);
  return facts;
}

export const inSearch = (tabId: number) => serial(tabId, "Checking", () => inPage(tabId, pageInSearch, []));
