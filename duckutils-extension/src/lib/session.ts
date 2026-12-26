// The debugger sessions of the tabs: one action at a time per tab, holds, live previews, and what the
// user decided (Stop, Pause, Take over).

import { attach, sleep } from "./attach.ts";
import type { Target } from "./attach.ts";
import * as control from "./control.ts";
import * as indicator from "./indicator.ts";
import { MAX_HOLD_SECONDS } from "./protocol.ts";
import { TAGS } from "./tags.ts";

export type Send = (method: string, params?: Record<string, unknown>) => Promise<any>;

// One action at a time per tab: a second attach while the first is running fails with
// "Another debugger is already attached", which is what overlapping list/read/click calls hit.
const queues = new Map<number, Promise<unknown>>();

// Tabs the user pressed "Stop" on, and until when actions there are refused.
export const stopped = new Map<number, number>();

export const STOP_MS = 60_000;

export function checkStopped(tabId: number) {
  if ((stopped.get(tabId) ?? 0) > Date.now()) throw new Error("The user pressed Stop on this tab. Do not retry.");
}

// The debugger sessions of running actions, so "Stop" can cut them off.
export const running = new Map<number, chrome.debugger.Debuggee>();

// Pause and Take over apply to what the web app asks for; the side panel is the user's own.
let gating = false;
export const enableGating = () => void (gating = true);

// Chrome ends a worker that spends five minutes on one request, so the wait ends a little before.
const PAUSE_MS = (MAX_HOLD_SECONDS - 5) * 1000;

/** Waits while the user has the tab paused; throws once they stopped it or took it over. */
export async function gate(tabId: number) {
  if (!gating) return;
  const end = Date.now() + PAUSE_MS;
  for (;;) {
    checkStopped(tabId);
    const state = await control.get(tabId);
    if (state.took) throw control.tookOver();
    if (!state.paused) return;
    if (Date.now() >= end) throw control.pausedTimeout();
    await sleep(300); // the storage read of each turn also keeps the worker awake
  }
}

/** Throws when the user took the tab over, e.g. while an action was running. */
export async function ensureNotTaken(tabId: number) {
  if (gating && (await control.get(tabId)).took) throw control.tookOver();
}

// Without a label the picture on the page is left as it is: looking at the tab is not an action.
const RETRY = Symbol("paused again");

export async function serial<T>(tabId: number, label: string | null, job: () => Promise<T>): Promise<T> {
  const shown = async () => {
    checkStopped(tabId);
    if (label !== null && gating) {
      const state = await control.get(tabId);
      if (state.took) throw control.tookOver();
      // paused while this waited its turn: leave the queue, so looking at the tab still works
      if (state.paused) return RETRY;
    }
    if (label !== null) await indicator.start(tabId, label);
    try {
      return await job();
    } finally {
      if (label !== null) indicator.stop(tabId);
      checkStopped(tabId); // an action cut off by "Stop" reports that, not the debugger's error
      if (label !== null) await ensureNotTaken(tabId);
    }
  };
  for (;;) {
    if (label !== null) await gate(tabId);
    const run = (queues.get(tabId) ?? Promise.resolve()).then(shown, shown);
    const tail = run.catch(() => {});
    queues.set(tabId, tail);
    void tail.then(() => queues.get(tabId) === tail && queues.delete(tabId));
    const value = await run;
    if (value !== RETRY) return value as T;
  }
}

// Tabs held attached by "attach": actions reuse the session and leave it in place.
const holds = new Map<number, { target: Target; timer: ReturnType<typeof setTimeout> }>();

export async function release(tabId: number) {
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

export async function lose(tabId: number, reason: string) {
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
    const timer = setTimeout(() => void serial(tabId, null, () => release(tabId)), seconds * 1000);
    holds.set(tabId, { target, timer });
    if (!held) await indicator.start(tabId, TAGS.debug);
    indicator.held(tabId, Date.now() + seconds * 1000);
  });

/** Ends a hold early; false when the tab was not held. */
export const unhold = (tabId: number) => serial(tabId, null, () => release(tabId));

export function withDebugger<T>(tabId: number, label: string | null, work: (send: Send) => Promise<T>) {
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

export async function evaluate(send: Send, expression: string) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

/** Shows the tag while `job` runs, without holding the tab's queue: for "wait" and for a tab being opened. */
export async function tagged<T>(tabId: number, tag: string, job: () => Promise<T>) {
  if ((stopped.get(tabId) ?? 0) > Date.now() || (gating && (await control.get(tabId)).took)) return job();
  void indicator.start(tabId, tag);
  try {
    return await job();
  } finally {
    indicator.stop(tabId);
  }
}
