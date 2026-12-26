import { getPlatform } from "@duckutils/platform/registry";
import { isBrowserEnabled } from "./constants.ts"; // with the extension: the tests run this file in Node
import type { BarState, BrowserRequest, BrowserResult } from "./models";

type ModeName = "manual" | "auto" | "full";
let readMode: (() => ModeName) | undefined;

/** A ping is answered at once by an extension that is there. */
const PING_TIMEOUT_MS = 3_000;

// the errors below go to the assistant, not to the screen
const NO_EXTENSION = "The Duck extension is not available."; // i18n-ignore

/** Where the user's permission mode is read from; set once by the store, so this file needs no store. */
export function provideMode(read: () => ModeName) {
  readMode = read;
}

/**
 * Hands one request to the browser of the user (through the platform: the extension on the web, the desktop bridge on
 * the desktop) and waits for its answer. It never throws: a missing extension, a timeout or a runtime error come back
 * as `{ ok: false, error }`. Without `timeoutMs` the platform decides how long.
 */
export async function askExtension(
  request: BrowserRequest,
  timeoutMs?: number,
): Promise<BrowserResult> {
  // the mode is the user's setting, never the model's: every request carries it, and `auto` for older extensions
  const given = readMode?.();
  const stamped: BrowserRequest = given
    ? { ...request, mode: given, auto: given !== "manual" }
    : request;
  const browser = getPlatform().browser;
  if (!browser) return { id: request.id, ok: false, error: NO_EXTENSION };
  return browser.request<BrowserResult>(
    stamped,
    timeoutMs === undefined ? undefined : { timeoutMs },
  );
}

let bars = 0;

/**
 * Tells the bar over the controlled page what DuckAI is doing. Fire and forget: the page never waits for it and an
 * extension without the action, or none at all, changes nothing.
 */
export function setBar(state: BarState, label?: string) {
  if (!isBrowserEnabled()) return;
  bars += 1;
  void askExtension({ id: `bar-${bars}`, action: "bar", state, label }, PING_TIMEOUT_MS).catch(
    () => {},
  );
}

/** Whether the extension is there and accepts this page. */
export async function pingExtension(enabled = isBrowserEnabled()): Promise<boolean> {
  // switched off: the extension is not even asked
  const browser = getPlatform().browser;
  if (!enabled || !browser) return false;
  return (await browser.status()).connected;
}
