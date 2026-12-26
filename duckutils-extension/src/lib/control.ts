// What the user decided about a tab from the bar on the page: paused, or taken over. Kept in session
// storage, so it survives the service worker being stopped.

export interface Control {
  paused?: boolean;
  /** Set by "Take over", with the run it ended. */
  took?: { runId?: string };
  /** The last run that sent a request for the tab. */
  runId?: string;
  /** Steps of that run on the tab, shown on the bar. */
  step?: number;
  /** When the last step was, in ms since 1970. */
  at?: number;
  /** The bar is collapsed to a small pill. */
  minimised?: boolean;
}

/** A failure the web app tells apart by its code. */
export class CodedError extends Error {
  readonly code: "user_took_over" | "paused_timeout";

  constructor(code: "user_took_over" | "paused_timeout", message: string) {
    super(message);
    this.code = code;
  }
}

export const tookOver = () => new CodedError("user_took_over", "The user took over this tab. Stop and ask what they want.");
export const pausedTimeout = () =>
  new CodedError("paused_timeout", "The user paused DuckAI on this tab and has not resumed. Ask what they want.");

const PREFIX = "control:";
// Without a runId, this long with no step starts the count again.
const STEPS_IDLE_MS = 10 * 60_000;

export const get = async (tabId: number): Promise<Control> =>
  ((await chrome.storage.session.get(PREFIX + tabId))[PREFIX + tabId] as Control | undefined) ?? {};

// One write at a time, so a step being counted does not undo a "Pause".
let last: Promise<unknown> = Promise.resolve();

export function update(tabId: number, change: (control: Control) => void): Promise<Control> {
  const next = last.then(async () => {
    const control = await get(tabId);
    change(control);
    await chrome.storage.session.set({ [PREFIX + tabId]: control });
    return control;
  });
  last = next.catch(() => {});
  return next;
}

/**
 * Lets a request for the tab in, or throws "user_took_over". A taken over tab is let go of by a new run:
 * a request with another `runId` than the run that was ended, or, without a `runId`, an "open".
 */
export async function admit(tabId: number, runId: string | undefined, opening: boolean) {
  let refused = false;
  await update(tabId, (control) => {
    if (runId !== undefined && runId !== control.runId) control.step = 0;
    if (control.took) {
      const fresh = runId === undefined ? opening : runId !== control.took.runId;
      if (fresh) {
        delete control.took;
        control.step = 0;
      } else refused = true;
    }
    if (!refused && runId !== undefined) control.runId = runId;
  });
  if (refused) throw tookOver();
}

/** Counts a step and returns its number. */
export async function countStep(tabId: number) {
  const control = await update(tabId, (state) => {
    if (state.at && Date.now() - state.at > STEPS_IDLE_MS) state.step = 0;
    state.step = (state.step ?? 0) + 1;
    state.at = Date.now();
  });
  return control.step!;
}

/** The tabs that are paused, to draw their bar again after the worker was stopped. */
export async function pausedTabs() {
  const all = (await chrome.storage.session.get(null)) as Record<string, Control>;
  return Object.entries(all)
    .filter(([key, control]) => key.startsWith(PREFIX) && control.paused)
    .map(([key, control]) => ({ tabId: Number(key.slice(PREFIX.length)), control }));
}

export const forget = (tabId: number) => chrome.storage.session.remove(PREFIX + tabId);
