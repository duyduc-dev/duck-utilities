// What DuckAI can do to a tab. Each action attaches the debugger and detaches when done,
// so Chrome's "started debugging" banner is only there while something is happening.

import type { Ask } from "./ask.ts";
import { AttachError, expectUrl, message, opened, sleep, waitForWeb } from "./attach.ts";
import { askOnPage, dismissOnPage } from "./confirm.ts";
import * as indicator from "./indicator.ts";
import { pageContext } from "./page/context.ts";
import type { PageContext, Rect } from "./page/context.ts";
import { pageClick, pageDescribe, pageFieldChanged, pageFieldKind, pageFocusField, pageInSearch, pagePoint, pageScroll, pageSelect, pageType } from "./page/elements.ts";
import type { ScrollDirection } from "./page/elements.ts";
import { pageList } from "./page/list.ts";
import type { PageElement } from "./page/list.ts";
import { pageSettle, settleScript } from "./page/settle.ts";
import { READ_LIMIT } from "./protocol.ts";
import type { ElementFacts } from "./risk.ts";
import { evaluate, serial, withDebugger } from "./session.ts";
import type { Send } from "./session.ts";
import { TAGS } from "./tags.ts";

// The page may navigate while we wait (context destroyed); that is not an error, we just give it time.
async function settle(send: Send, quiet = 500, cap = 4000) {
  try {
    await send("Runtime.evaluate", { expression: settleScript(quiet, cap), awaitPromise: true, returnByValue: true });
  } catch {
    await sleep(800);
  }
}

const NOT_EDITABLE = 'That element is not a text field. Choose one marked "editable" in "list" or "find".';

const UNCHANGED = "The text did not appear in the field. The site may need it clicked first, or may not accept typed text there.";

const GONE = 'That element is gone. Send "list" again.';

async function show(tabId: number, spot: NonNullable<ReturnType<typeof pagePoint>>, tag: string) {
  await indicator.point(tabId, spot, tag);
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
    indicator.about(tabId, new URL(url).host);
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
    await indicator.without(tabId, async () => {
      await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, text });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    });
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

/** What a step is about, to show the user; empty when the page cannot say. */
export const context = (tabId: number, index: number | null): Promise<PageContext> =>
  withFallback(
    "context",
    () => withDebugger<PageContext>(tabId, TAGS.wait, (send) => evaluate(send, `(${pageContext})(${index})`)),
    () => serial(tabId, TAGS.wait, () => inPage(tabId, pageContext, [index])),
  ).catch(() => ({}));

/** Asks on the page. It holds the tab's queue, so DuckAI cannot press or click its own question. */
export const confirm = (tabId: number, ask: Ask, ms: number, inChat: boolean, rect?: Rect, cancelled = () => false) =>
  serial(tabId, TAGS.wait, async () =>
    cancelled() ? "unanswered" : indicator.asking(tabId, ask.title, () => askOnPage(tabId, ask, ms, inChat, rect)),
  );

export const dismiss = (tabId: number) => dismissOnPage(tabId);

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
