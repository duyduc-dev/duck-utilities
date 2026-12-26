// What DuckAI can do to a tab. Each action attaches the debugger and detaches when done,
// so Chrome's "started debugging" banner is only there while something is happening.

import { isAllowedOrigin } from "./config.ts";
import { askOnPage, dismissOnPage } from "./confirm.ts";
import * as indicator from "./indicator.ts";
import { READ_LIMIT } from "./protocol.ts";
import type { ElementFacts } from "./risk.ts";
import { TAGS } from "./tags.ts";

export type Send = (method: string, params?: Record<string, unknown>) => Promise<any>;

export interface PageElement {
  tag: string;
  label: string;
  /** False for a text field that is there but transparent or without size. */
  visible: boolean;
  inViewport: boolean;
  /** Text can be typed into it. */
  editable: boolean;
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
  void lose(tabId, "The user pressed Stop on this tab");
  void indicator.clear(tabId);
});

// Without a label the picture on the page is left as it is: looking at the tab is not an action.
function serial<T>(tabId: number, label: string | null, job: () => Promise<T>): Promise<T> {
  const shown = async () => {
    checkStopped(tabId);
    if (label !== null) await indicator.start(tabId, label);
    try {
      return await job();
    } finally {
      if (label !== null) indicator.stop(tabId);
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
  if (!watched.has(tabId)) await chrome.debugger.detach(held.target).catch(() => {});
  return true;
}

// Tabs a live preview is streaming: their debugger session stays until the preview ends.
const watched = new Map<number, { target: Target; lost: (reason: string) => void }>();

async function lose(tabId: number, reason: string) {
  const viewer = watched.get(tabId);
  if (!viewer) return;
  watched.delete(tabId);
  if (!holds.has(tabId)) await chrome.debugger.detach(viewer.target).catch(() => {});
  viewer.lost(reason);
}

/** Attaches for a preview. `lost` is called if the session ends other than by `unwatch`. */
export const watch = (tabId: number, lost: (reason: string) => void) =>
  serial(tabId, null, async () => {
    const target = holds.get(tabId)?.target ?? (await attach(tabId));
    watched.set(tabId, { target, lost });
    const send: Send = (method, params) => chrome.debugger.sendCommand(target, method, params);
    // Background tabs are throttled and may not paint; make the page think it is in front.
    await send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    return { target, send };
  });

/** Ends what `watch` began; a hold or a running action keeps its own session. */
export const unwatch = (tabId: number) =>
  serial(tabId, null, async () => {
    const viewer = watched.get(tabId);
    if (!viewer) return;
    watched.delete(tabId);
    if (!holds.has(tabId)) await chrome.debugger.detach(viewer.target).catch(() => {});
  }).catch(() => {}); // e.g. after "Stop"

// The user pressed "Cancel" on the banner, opened DevTools, or the tab closed.
chrome.debugger.onDetach.addListener((source) => {
  for (const [tabId, { target, lost }] of watched) {
    if (source.tabId !== tabId && !(source.targetId && source.targetId === target.targetId)) continue;
    watched.delete(tabId);
    lost("Chrome ended the debugging session");
  }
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
  serial(tabId, TAGS.debug, async () => {
    const held = holds.get(tabId);
    clearTimeout(held?.timer);
    const target = held?.target ?? watched.get(tabId)?.target ?? (await attach(tabId));
    const timer = setTimeout(() => void serial(tabId, TAGS.debug, () => release(tabId)), seconds * 1000);
    holds.set(tabId, { target, timer });
    if (!held) await indicator.start(tabId, TAGS.debug);
    indicator.held(tabId, Date.now() + seconds * 1000);
  });

/** Ends a hold early; false when the tab was not held. */
export const unhold = (tabId: number) => serial(tabId, TAGS.debug, () => release(tabId));

function withDebugger<T>(tabId: number, label: string | null, work: (send: Send) => Promise<T>) {
  return serial(tabId, label, async () => {
    const target = holds.get(tabId)?.target ?? watched.get(tabId)?.target ?? (await attach(tabId));
    running.set(tabId, target);
    try {
      const send: Send = (method, params) => chrome.debugger.sendCommand(target, method, params);
      // Background tabs are throttled and report nothing visible; make the page think it has focus.
      await send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      return await work(send);
    } finally {
      running.delete(tabId);
      if (!holds.has(tabId) && !watched.has(tabId)) await chrome.debugger.detach(target).catch(() => {});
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

// Sent to the page: brings the element into view and says where it is in the top page's viewport.
const pagePoint = (index: number) => {
  const element = (window as any).__duckElements?.[index] as HTMLElement | undefined;
  if (!element?.isConnected) return null;
  element.scrollIntoView({ block: "center", inline: "center" });
  const box = element.getBoundingClientRect();
  let x = box.x + box.width / 2;
  let y = box.y + box.height / 2;
  // inside a frame, add where the frame is
  for (let frame = element.ownerDocument.defaultView?.frameElement; frame; frame = frame.ownerDocument.defaultView?.frameElement) {
    const outer = frame.getBoundingClientRect();
    const style = frame.ownerDocument.defaultView!.getComputedStyle(frame);
    x += outer.x + frame.clientLeft + parseFloat(style.paddingLeft);
    y += outer.y + frame.clientTop + parseFloat(style.paddingTop);
  }
  return { x, y };
};

const NOT_EDITABLE = 'That element is not a text field. Choose one marked "editable" in "list" or "find".';
const UNCHANGED = "The text did not appear in the field. The site may need it clicked first, or may not accept typed text there.";

// Sent to the page: whether text can go into the element. "opens" is a box that gets its field when clicked.
const pageFieldKind = (index: number): "gone" | "editable" | "opens" | "no" => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement | undefined;
  if (!element?.isConnected) return "gone";
  const tag = element.tagName;
  const writable = !element.disabled && !element.readOnly;
  const textInput = tag === "INPUT" && !/^(button|submit|reset|checkbox|radio|file|image|range|color|hidden)$/.test(element.type);
  if (element.isContentEditable || (writable && (tag === "TEXTAREA" || textInput))) return "editable";
  return /^(combobox|textbox|searchbox)$/.test(element.getAttribute("role") ?? "") ? "opens" : "no";
};

// Sent to the page after the click: puts the focus on the field and remembers what it held.
const pageFocusField = (index: number): boolean => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement;
  const deepest = () => {
    let active = document.activeElement as any;
    for (;;) {
      const inner = active?.shadowRoot?.activeElement ?? (active?.tagName === "IFRAME" ? active.contentDocument?.activeElement : null);
      if (!inner) return active;
      active = inner;
    }
  };
  const fits = (node: any) => !!node && (node.isContentEditable || node.tagName === "INPUT" || node.tagName === "TEXTAREA");
  let field: any = deepest();
  if (fits(element)) {
    // the click may have landed on something lying over the field
    if (field !== element && !element.contains(field)) element.focus();
    field = deepest();
    if (field !== element && !element.contains(field)) return false;
    field = element;
  }
  if (!fits(field)) return false;
  (window as any).__duckField = { field, before: field.isContentEditable ? field.textContent : field.value };
  return true;
};

const pageFieldChanged = (): boolean => {
  const held = (window as any).__duckField;
  delete (window as any).__duckField;
  if (!held) return true;
  return (held.field.isContentEditable ? held.field.textContent : held.field.value) !== held.before;
};

const GONE = 'That element is gone. Send "list" again.';

async function show(tabId: number, spot: NonNullable<ReturnType<typeof pagePoint>>, tag: string) {
  await indicator.point(tabId, spot.x, spot.y, tag);
  await indicator.ripple(tabId);
}

async function clickElement(tabId: number, send: Send, index: number, tag: string) {
  const spot: ReturnType<typeof pagePoint> = await evaluate(send, `(${pagePoint})(${index})`);
  if (!spot) throw new Error(GONE);
  await show(tabId, spot, tag);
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
// nothing from this file. Field values are not read, so typed passwords stay in the page. It looks
// inside open shadow roots and same-origin frames. With a query it keeps only matching elements, best
// match first; "click" counts in the returned list.
const pageList = (query: string): PageElement[] => {
  const selector =
    'a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=menuitem], [role=tab], [role=textbox], [role=searchbox], [role=combobox], [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]';
  const LIMIT = 100;
  const tidy = (text: string | null | undefined) => (text ?? "").trim().replace(/\s+/g, " ");
  // case- and accent-insensitive; "đ" has no decomposed form
  const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
  const wanted = fold(tidy(query));

  const candidates: { element: HTMLElement; hidden: boolean }[] = [];
  const walk = (root: Document | ShadowRoot, hidden: boolean) => {
    for (const element of root.querySelectorAll<HTMLElement>("*")) {
      if (element.matches(selector)) candidates.push({ element, hidden });
      if (element.shadowRoot) walk(element.shadowRoot, hidden);
      if (element.tagName === "IFRAME") {
        let inner: Document | null = null;
        try {
          inner = (element as HTMLIFrameElement).contentDocument;
        } catch {
          /* another origin */
        }
        if (inner) walk(inner, hidden || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
      }
    }
  };
  walk(document, false);

  const found = candidates.flatMap(({ element, hidden }, order) => {
    const field = element as HTMLInputElement;
    const tag = element.tagName;
    const editable =
      element.isContentEditable ||
      (!field.disabled && !field.readOnly &&
        (tag === "TEXTAREA" || (tag === "INPUT" && !/^(button|submit|reset|checkbox|radio|file|image|range|color)$/.test(field.type))));
    const box = element.getBoundingClientRect();
    const visible = !hidden && box.width > 0 && box.height > 0 && element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    // a composer can be transparent or without size and still take text
    if (!visible && !(editable && element.checkVisibility({ visibilityProperty: true }))) return [];

    const attribute = (name: string) => tidy(element.getAttribute(name));
    const root = element.getRootNode() as Document;
    const labelledBy = tidy(attribute("aria-labelledby").split(" ").map((id) => (id && root.getElementById?.(id)?.innerText) || "").join(" "));
    const hint = attribute("aria-placeholder") || attribute("data-placeholder") || tidy(element.querySelector("[data-placeholder]")?.getAttribute("data-placeholder"));
    const buttonValue = tag === "INPUT" && ["button", "submit"].includes(field.type) ? tidy(field.value) : "";
    const own = tidy(field.labels?.[0]?.innerText);
    // what is in a text field is not its name
    const names = editable || /^(textbox|searchbox|combobox)$/.test(attribute("role"))
      ? [attribute("aria-label"), labelledBy, tidy(field.placeholder), hint, own, attribute("title"), attribute("name")]
      : [attribute("aria-label"), tidy(element.innerText), buttonValue, tidy(field.placeholder), hint, labelledBy, attribute("name"), attribute("title")];

    let rank = wanted ? -1 : 0;
    for (const name of wanted ? [...names, attribute("title")] : []) {
      const text = fold(name);
      const score = text === wanted ? 0 : text.startsWith(wanted) ? 1 : text.includes(wanted) ? 2 : -1;
      if (score >= 0 && (rank < 0 || score < rank)) rank = score;
    }
    if (rank < 0) return [];

    let x = box.x;
    let y = box.y;
    for (let frame = element.ownerDocument.defaultView?.frameElement; frame; frame = frame.ownerDocument.defaultView?.frameElement) {
      const outer = frame.getBoundingClientRect();
      x += outer.x + frame.clientLeft;
      y += outer.y + frame.clientTop;
    }
    const inViewport = x + box.width > 0 && y + box.height > 0 && x < innerWidth && y < innerHeight;
    const label = (names.find(Boolean) ?? "").slice(0, 60);
    return [{ element, order, rank, entry: { tag: tag.toLowerCase(), label, visible, inViewport, editable } }];
  });

  // Too many: keep the text fields, then what is on screen; a composer is often last in a long page.
  const weight = (item: (typeof found)[number]) => (item.entry.editable ? 0 : item.entry.inViewport ? 1 : 2);
  found.sort((a, b) => a.rank - b.rank || weight(a) - weight(b) || a.order - b.order);
  const kept = found.slice(0, LIMIT);
  if (!wanted) kept.sort((a, b) => a.order - b.order);
  (window as any).__duckElements = kept.map((item) => item.element);
  (window as any).__duckLabels = kept.map((item) => item.entry.label);
  return kept.map((item) => item.entry);
};

const pageClick = (index: number): boolean => {
  const element = (window as any).__duckElements?.[index] as HTMLElement | undefined;
  if (!element?.isConnected) return false;
  element.scrollIntoView({ block: "center", inline: "center" });
  element.click();
  return true;
};

// Typing without the debugger. The field has been checked with pageFieldKind.
const pageType = (index: number, text: string): boolean => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement;
  element.scrollIntoView({ block: "center", inline: "center" });
  element.focus();
  if (element.isContentEditable) {
    const before = element.textContent;
    element.ownerDocument.execCommand("insertText", false, text);
    return !text || element.textContent !== before;
  }
  // The native setter keeps React-style controlled inputs in step.
  const proto = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const before = element.value;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, before + text);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  return !text || element.value !== before;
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
    if (text !== null) {
      const kind = await inPage(tabId, pageFieldKind, [index]);
      if (kind === "gone") throw new Error(GONE);
      if (kind !== "editable") throw new Error(NOT_EDITABLE);
    }
    const spot = await inPage(tabId, pagePoint, [index]);
    if (spot) await show(tabId, spot, text === null ? TAGS.click : TAGS.type);
    if (text === null) {
      if (!(await inPage(tabId, pageClick, [index]))) throw new Error(GONE);
    } else if (!(await inPage(tabId, pageType, [index, text]))) throw new Error(UNCHANGED);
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
  withDebugger<string>(tabId, TAGS.read, (send) =>
    indicator.without(tabId, async () => (await send("Page.captureScreenshot", { format: "png" })).data),
  );

export const list = (tabId: number, query = "") =>
  withFallback(
    "list",
    () =>
      withDebugger<PageElement[]>(tabId, TAGS.read, async (send) => {
        await settle(send);
        return evaluate(send, `(${pageList})(${JSON.stringify(query)})`) as Promise<PageElement[]>;
      }),
    () => serial(tabId, TAGS.read, () => scripting.list(tabId, query)),
  );

// Returns after the page has had a moment to react, so the next "list" sees the new page.
export const click = (tabId: number, index: number) =>
  withFallback(
    "click",
    () =>
      withDebugger(tabId, TAGS.click, async (send) => {
        await clickElement(tabId, send, index, TAGS.click);
        await sleep(300);
        await settle(send, 600, 3000);
      }),
    () => serial(tabId, TAGS.click, () => scripting.act(tabId, index, null)),
  );

export const type = (tabId: number, index: number, text: string) =>
  withFallback(
    "type",
    () =>
      withDebugger(tabId, TAGS.type, async (send) => {
        // before clicking: typing must not press some button that was asked for by mistake
        const kind = await evaluate(send, `(${pageFieldKind})(${index})`);
        if (kind === "gone") throw new Error(GONE);
        if (kind === "no") throw new Error(NOT_EDITABLE);
        await clickElement(tabId, send, index, TAGS.type);
        if (!(await evaluate(send, `(${pageFocusField})(${index})`))) throw new Error(NOT_EDITABLE);
        await send("Input.insertText", { text });
        if (text && !(await evaluate(send, `(${pageFieldChanged})()`))) throw new Error(UNCHANGED);
        await settle(send, 300, 1500);
      }),
    () => serial(tabId, TAGS.type, () => scripting.act(tabId, index, text)),
  );

// Visible text of the page. Input values are not part of innerText, so passwords stay in the page.
export const read = (tabId: number) =>
  withFallback(
    "read",
    () =>
      withDebugger<string>(tabId, TAGS.read, async (send) => {
        await settle(send);
        return evaluate(send, `(document.body?.innerText ?? "").slice(0, ${READ_LIMIT})`);
      }),
    () => serial(tabId, TAGS.read, () => scripting.read(tabId)),
  );

const PREVIEW_SIDE = 1000;
const PREVIEW_QUALITY = 60;

/** A JPEG of what the tab shows, overlay included, with its long side at most `side` px. */
export async function picture(send: Send, side: number, quality: number) {
  const [width, height, ratio] = (await evaluate(send, "[innerWidth, innerHeight, devicePixelRatio]")) as number[];
  const { cssVisualViewport: view } = await send("Page.getLayoutMetrics");
  // The picture comes out at the screen's pixel density, so the scale allows for it.
  const scale = Math.min(1, side / (Math.max(width!, height!) * ratio!));
  const clip = { x: view.pageX, y: view.pageY, width, height, scale };
  return (await send("Page.captureScreenshot", { format: "jpeg", quality, clip })).data as string;
}

/** For one picture of the live view: a small JPEG with DuckAI's banner, pointer and tag left in. */
export const preview = (tabId: number) =>
  withDebugger<string>(tabId, null, (send) => picture(send, PREVIEW_SIDE, PREVIEW_QUALITY));

const NAVIGATE_CAP_MS = 15000;

/** Waits until the tab has finished loading and the page has stopped changing. */
export async function waitForPage(tabId: number) {
  await waitForWeb(tabId, NAVIGATE_CAP_MS);
  // Best effort: a page scripts cannot run in is still loaded.
  await inPage(tabId, pageSettle, [600, 4000]).catch(() => {});
}

export const navigate = (tabId: number, url: string) =>
  serial(tabId, TAGS.open, async () => {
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
  serial(tabId, TAGS.back, async () => {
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
  serial(tabId, TAGS.scroll, async () => {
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
  withDebugger(tabId, TAGS.press, async (send) => {
    const { code, text, key = name } = KEYS[name]!;
    const event = { key, code: name, windowsVirtualKeyCode: code };
    await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, text });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    await sleep(300);
    await settle(send, 600, 3000);
  });

/** Puts the mouse over an element, for menus that open on hover. */
export const hover = (tabId: number, index: number) =>
  withDebugger(tabId, TAGS.hover, async (send) => {
    const spot: ReturnType<typeof pagePoint> = await evaluate(send, `(${pagePoint})(${index})`);
    if (!spot) throw new Error(GONE);
    await show(tabId, spot, TAGS.hover);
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
  const { chosen, error } = await withFallback(
    "select",
    () =>
      withDebugger<ReturnType<typeof pageSelect>>(tabId, TAGS.select, async (send) => {
        const spot: ReturnType<typeof pagePoint> = await evaluate(send, `(${pagePoint})(${index})`);
        if (spot) await show(tabId, spot, TAGS.select);
        const result = await evaluate(send, `(${pageSelect})(${index}, ${JSON.stringify(option)})`);
        await settle(send, 400, 2000);
        return result;
      }),
    () =>
      serial(tabId, TAGS.select, async () => {
        const spot = await inPage(tabId, pagePoint, [index]);
        if (spot) await show(tabId, spot, TAGS.select);
        return inPage(tabId, pageSelect, [index, option]);
      }),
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
  __STORE_BUILD__ ? Promise.reject(new Error("Unknown action")) : withDebugger<string>(tabId, TAGS.run, async (send) => {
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

/** Shows the tag while `job` runs, without holding the tab's queue: for "wait" and for a tab being opened. */
export async function tagged<T>(tabId: number, tag: string, job: () => Promise<T>) {
  if ((stopped.get(tabId) ?? 0) > Date.now()) return job();
  void indicator.start(tabId, tag);
  try {
    return await job();
  } finally {
    indicator.stop(tabId);
  }
}

/** Asks on the page. It holds the tab's queue, so DuckAI cannot press or click its own question. */
export const confirm = (tabId: number, question: string, detail: string, ms: number, cancelled = () => false) =>
  serial(tabId, TAGS.wait, async () => (cancelled() ? "unanswered" : askOnPage(tabId, question, detail, ms)));

export const dismiss = (tabId: number) => dismissOnPage(tabId);

// Sent to the page: what an element of the last list is, to judge the risk and to name it to the user.
const pageDescribe = (index: number): ElementFacts | null => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement | undefined;
  if (!element?.isConnected) return null;
  const name: string = (window as any).__duckLabels?.[index] ?? "";
  const autocomplete = element.getAttribute("autocomplete") ?? "";
  return {
    name: name.slice(0, 120),
    secret: element.type === "password" || /password|cc-|one-time-code/.test(autocomplete),
    submits: !!element.form && element.type === "submit" && !element.closest("[role=search]") && !element.form.querySelector("input[type=search]"),
  };
};

/** Whether Enter or Space would act in a search box only. */
const pageInSearch = () => {
  let active = document.activeElement as any;
  for (;;) {
    const inner = active?.shadowRoot?.activeElement ?? (active?.tagName === "IFRAME" ? active.contentDocument?.activeElement : null);
    if (!inner) return !!active?.matches("input[type=search], [role=search] input, [role=searchbox]");
    active = inner;
  }
};

export async function describe(tabId: number, index: number) {
  const facts = await withFallback(
    "describe",
    () => withDebugger<ElementFacts | null>(tabId, TAGS.read, (send) => evaluate(send, `(${pageDescribe})(${index})`)),
    () => serial(tabId, TAGS.read, () => inPage(tabId, pageDescribe, [index])),
  );
  if (!facts) throw new Error(GONE);
  return facts;
}

export const inSearch = (tabId: number) => serial(tabId, TAGS.read, () => inPage(tabId, pageInSearch, []));
