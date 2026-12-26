// What a tab shows while DuckAI works on it: a frame around the page, a strip at the top, a bar at the
// bottom with Pause, Take over and Stop, and a pointer that goes where DuckAI acts. Design:
// docs/design/artboards/GlassRemoteTab and GlassRemoteStates.

import { pageIndicator } from "./page/overlay.ts";
import type { View } from "./page/overlay.ts";
import { TAGS } from "./tags.ts";

// How long it stays after the last action, so the user can still reach Pause between two steps.
const LINGER_MS = 15_000;

// How long a bar set from outside stays when nothing changes it.
const BAR_MS = 5 * 60_000;

// How long the pointer's tag and the target's outline stay after the action.
const TAG_MS = 2000;

// The time the pointer takes to travel; a click waits for it.
const MOVE_MS = 550;

export const STOP_MESSAGE = "duckai-stop";

export const OPEN_CHAT_MESSAGE = "duckai-open-chat";

/** With `what`: "pause", "resume", "take_over", "minimise" or "expand". */
export const CONTROL_MESSAGE = "duckai-control";

export type BarState = "working" | "needs_you";

export interface Spot {
  x: number;
  y: number;
  /** The size of the target, to outline it. */
  w?: number;
  h?: number;
  /** What the target is called. */
  name?: string;
}

interface Mark {
  uses: number;
  tag: string;
  about: string;
  step: number;
  paused: boolean;
  minimised: boolean;
  /** Set by the web app's "bar". */
  bar?: { state: BarState; label: string };
  /** DuckAI itself is asking the user. */
  asking?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  click: number;
  tagUntil?: number;
  until?: number;
  hidden: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const marked = new Map<number, Mark>();

// Where the pointer was last, for an action with no target after the picture has gone.
const lastSpot = new Map<number, { x: number; y: number }>();

const short = (text: string, length = 48) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

function viewOf(mark: Mark): View {
  const state = mark.paused ? "paused" : mark.asking !== undefined || mark.bar?.state === "needs_you" ? "needs_you" : "working";
  const joined = mark.tag === TAGS.type || mark.tag === TAGS.select ? " in" : "";
  const action = mark.about ? `${mark.tag}${joined} ${short(mark.about, 36)}` : mark.tag;
  const own = [mark.bar?.label || action, mark.step ? `step ${mark.step}` : ""].filter(Boolean).join(" · ");
  const detail = state === "needs_you" ? short(mark.asking ?? mark.bar?.label ?? "", 70) : own;
  const { minimised, x, y, w, h, click, tagUntil, until, hidden, tag } = mark;
  return { state, minimised, tag, detail, x, y, w, h, click, tagUntil, until, hidden };
}

// Only cosmetic: a page scripts cannot run in just gets nothing.
function draw(tabId: number) {
  const mark = marked.get(tabId);
  const messages = { stop: STOP_MESSAGE, chat: OPEN_CHAT_MESSAGE, control: CONTROL_MESSAGE };
  return chrome.scripting
    .executeScript({ target: { tabId }, func: pageIndicator, args: [mark ? viewOf(mark) : null, messages, MOVE_MS], injectImmediately: true })
    .catch(() => {});
}

function obtain(tabId: number) {
  let mark = marked.get(tabId);
  if (!mark) {
    mark = { uses: 0, tag: TAGS.wait, about: "", step: 0, paused: false, minimised: false, click: 0, hidden: false, ...lastSpot.get(tabId) };
    marked.set(tabId, mark);
  }
  clearTimeout(mark.timer);
  return mark;
}

// Takes it away after a while, unless something still holds it up.
function linger(tabId: number) {
  const mark = marked.get(tabId);
  if (!mark) return;
  clearTimeout(mark.timer);
  if (mark.uses > 0 || mark.paused || mark.asking !== undefined) return;
  mark.timer = setTimeout(() => {
    marked.delete(tabId);
    void draw(tabId);
  }, mark.bar ? BAR_MS : LINGER_MS);
}

export async function start(tabId: number, tag: string) {
  const mark = obtain(tabId);
  mark.uses++;
  Object.assign(mark, { tag, about: "", w: undefined, h: undefined, tagUntil: undefined });
  await draw(tabId);
}

export function stop(tabId: number) {
  const mark = marked.get(tabId);
  if (!mark) return;
  mark.uses--;
  // A hold keeps the picture up without being an action, so the tag fades under it too.
  if (mark.uses > (mark.until ? 1 : 0)) return;
  mark.tagUntil = Date.now() + TAG_MS;
  void draw(tabId);
  linger(tabId);
}

/** Moves the pointer there, outlines the target and waits until the pointer has arrived. */
export async function point(tabId: number, spot: Spot, tag: string) {
  const mark = marked.get(tabId);
  if (!mark) return;
  const { x, y, w, h, name = "" } = spot;
  Object.assign(mark, { x, y, w, h, tag, about: name });
  lastSpot.set(tabId, { x, y });
  await draw(tabId);
  await new Promise((resolve) => setTimeout(resolve, MOVE_MS));
}

/** Names what the running action is about, such as the site being opened. */
export function about(tabId: number, name: string) {
  const mark = marked.get(tabId);
  if (!mark) return;
  mark.about = name;
  void draw(tabId);
}

export function ripple(tabId: number) {
  const mark = marked.get(tabId);
  if (mark) mark.click++;
  return draw(tabId);
}

/** Shows the time left of a hold; `undefined` when it has ended. */
export function held(tabId: number, until: number | undefined) {
  const mark = marked.get(tabId);
  if (!mark) return;
  mark.until = until;
  void draw(tabId);
}

/** The number of the step, shown on the bar from the next action on. */
export function step(tabId: number, number: number) {
  const mark = obtain(tabId);
  mark.step = number;
  linger(tabId);
}

/** What "Pause" and the duck of the bar change. */
export function set(tabId: number, change: { paused?: boolean; minimised?: boolean; step?: number }) {
  Object.assign(obtain(tabId), change);
  linger(tabId);
  return draw(tabId);
}

/** The bar as the web app says; `null` when it has nothing more to say. */
export async function bar(tabId: number, value: { state: BarState; label: string } | null) {
  if (value) obtain(tabId).bar = value;
  else {
    const mark = marked.get(tabId);
    if (!mark) return;
    mark.bar = undefined;
    // nothing else holds it up: gone at once
    if (mark.uses <= 0 && !mark.paused && mark.asking === undefined) return clear(tabId);
  }
  linger(tabId);
  await draw(tabId);
}

/** Shows that DuckAI waits for the user's yes while `job` runs. */
export async function asking<T>(tabId: number, question: string, job: () => Promise<T>) {
  const mark = obtain(tabId);
  mark.asking = question;
  await draw(tabId);
  try {
    return await job();
  } finally {
    // "Stop" may have taken the picture away meanwhile
    if (marked.get(tabId) === mark) {
      mark.asking = undefined;
      linger(tabId);
      void draw(tabId);
    }
  }
}

/** Removes it at once, whoever still uses it. */
export async function clear(tabId: number) {
  clearTimeout(marked.get(tabId)?.timer);
  marked.delete(tabId);
  await draw(tabId);
}

/** True while it is out of sight for a click or a screenshot. */
export const isHidden = (tabId: number) => marked.get(tabId)?.hidden === true;

/** Runs `job` with it out of sight, so it is not in a screenshot and the bar takes no click or key. */
export async function without<T>(tabId: number, job: () => Promise<T>) {
  const set = async (hidden: boolean) => {
    const mark = marked.get(tabId);
    if (!mark) return;
    mark.hidden = hidden;
    await draw(tabId);
  };
  await set(true);
  try {
    return await job();
  } finally {
    await set(false);
  }
}

chrome.tabs.onRemoved.addListener((tabId) => void lastSpot.delete(tabId));

// A new page does not have the picture of the old one.
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status && marked.has(tabId)) void draw(tabId);
});
