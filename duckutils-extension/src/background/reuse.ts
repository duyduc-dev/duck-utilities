// "open" with a reuseKey (the web app sends the conversation): the tabs opened for it, one per address,
// so asking for an address again brings its tab forward instead of opening another.
// Kept in session storage because the service worker is stopped when idle.

export const MAX_REUSE_KEY = 100;
const MAX_TABS = 10;
// One storage entry per reuseKey.
const PREFIX = "reuse:";

interface Remembered {
  tabId: number;
  /** What "open" was asked for; the tab may have been redirected from it. */
  url: string;
}

const withoutFragment = (url: string) => {
  if (!URL.canParse(url)) return undefined;
  const { origin, pathname, search } = new URL(url);
  return `${origin}${pathname}${search}`;
};

const list = (value: unknown) => (Array.isArray(value) ? (value as Remembered[]) : []);

// Lists are read, changed and written back one change at a time, so none is lost.
let lastWrite: Promise<unknown> = Promise.resolve();
function write(job: () => Promise<void>) {
  const next = lastWrite.then(job, job);
  lastWrite = next.catch(() => {});
  return next;
}

/**
 * A tab remembered for the key that `usable` accepts and that is on this address, or else was opened for it.
 * The newest one wins.
 */
export async function rememberedTab(reuseKey: string, url: string, usable: (tab: chrome.tabs.Tab) => Promise<boolean>) {
  const key = PREFIX + reuseKey;
  const wanted = withoutFragment(url);
  let redirected: chrome.tabs.Tab | undefined;
  for (const item of list((await chrome.storage.session.get(key))[key]).reverse()) {
    const tab = await chrome.tabs.get(item.tabId).catch(() => undefined);
    if (!tab || !(await usable(tab))) continue;
    // pendingUrl first: a tab on its way elsewhere is no longer on this address
    if (withoutFragment(tab.pendingUrl || tab.url || "") === wanted) return tab;
    if (withoutFragment(item.url) === wanted) redirected ??= tab;
  }
  return redirected;
}

/** Adds a new tab to the key's list; past MAX_TABS the oldest is forgotten, not closed. */
export const rememberTab = (reuseKey: string, tabId: number, url: string) => write(async () => {
  const key = PREFIX + reuseKey;
  const items = list((await chrome.storage.session.get(key))[key]);
  await chrome.storage.session.set({ [key]: [...items, { tabId, url }].slice(-MAX_TABS) });
});

export function forgetClosedTabs() {
  chrome.tabs.onRemoved.addListener((tabId) => void write(async () => {
    const stored = await chrome.storage.session.get(null);
    for (const [key, value] of Object.entries(stored)) {
      if (!key.startsWith(PREFIX)) continue;
      const items = list(value);
      const left = items.filter((item) => item.tabId !== tabId);
      if (left.length === items.length) continue;
      if (left.length) await chrome.storage.session.set({ [key]: left });
      else await chrome.storage.session.remove(key);
    }
  }));
}

// Two opens for one key at the same time would each make a tab.
const queues = new Map<string, Promise<unknown>>();

export function oneAtATime<T>(reuseKey: string, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(reuseKey) ?? Promise.resolve()).then(job, job);
  const tail = run.catch(() => {});
  queues.set(reuseKey, tail);
  void tail.then(() => queues.get(reuseKey) === tail && queues.delete(reuseKey));
  return run;
}
