// The question DuckAI asks on the page it is working on: "Allow once" or "Don't allow".

import type { Ask } from "./ask.ts";
import type { Rect } from "./page/context.ts";
import { pageConfirm } from "./page/dialog.ts";

// The web app gives up on a request after 30 s, so a held countdown ends before that.
const MOST_MS = 25_000;

/** What the user answered; undefined when this page cannot show the question. */
export async function askOnPage(tabId: number, ask: Ask, ms: number, inChat: boolean, rect?: Rect) {
  try {
    const timing = { ms, most: Math.max(ms, MOST_MS), inChat };
    const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func: pageConfirm, args: [ask, timing, rect ?? null] });
    return frame?.result ?? "unanswered";
  } catch {
    // a page that moved on while asking gave no answer; one that scripts cannot run in cannot ask
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    return /^https?:/.test(tab?.url ?? "") ? "unanswered" : undefined;
  }
}

/** Takes the question away, unanswered. */
export const dismissOnPage = (tabId: number) =>
  chrome.scripting.executeScript({ target: { tabId }, func: () => (window as any).__duckaiConfirm?.("unanswered") }).catch(() => {});
