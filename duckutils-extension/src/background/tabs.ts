// Remembers the most recently active normal web page tab, so a request from the Duck tab
// (which is itself the active tab) knows which other tab the user means.
import { isAllowedOrigin } from "../lib/config.ts";

const KEY = "lastWebTabId";

export const isWebUrl = (url: string | undefined) => /^https?:/.test(url ?? "");

function isDuckTab(tab: chrome.tabs.Tab) {
  try {
    return isAllowedOrigin(new URL(tab.url ?? "").origin);
  } catch {
    return false;
  }
}

async function remember(tab: chrome.tabs.Tab | undefined) {
  if (tab?.id !== undefined && isWebUrl(tab.url) && !isDuckTab(tab)) {
    await chrome.storage.session.set({ [KEY]: tab.id });
  }
}

/** Makes a tab the default target, as if the user had just activated it. */
export const setDefaultTab = (tabId: number) => chrome.storage.session.set({ [KEY]: tabId });

export function trackWebTabs() {
  chrome.tabs.onActivated.addListener(({ tabId }) => {
    chrome.tabs.get(tabId).then(remember, () => {});
  });
  chrome.tabs.onUpdated.addListener((_tabId, _change, tab) => {
    if (tab.active) void remember(tab);
  });
}

/** The remembered tab, or the newest other web tab if that one is gone. */
export async function defaultTab(senderTabId: number | undefined) {
  const stored = (await chrome.storage.session.get(KEY))[KEY];
  if (typeof stored === "number" && stored !== senderTabId) {
    const tab = await chrome.tabs.get(stored).catch(() => undefined);
    if (tab && isWebUrl(tab.url || tab.pendingUrl) && !isDuckTab(tab)) return tab;
  }
  // The remembered tab is closed or now shows e.g. another extension's page.
  const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
  return tabs
    .filter((tab) => tab.id !== senderTabId && isWebUrl(tab.url) && !isDuckTab(tab))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
}
