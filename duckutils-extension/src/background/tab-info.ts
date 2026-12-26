// A tab as the web app is told about it.

import type { TabInfo } from "../lib/protocol.ts";

export const toInfo = (tab: chrome.tabs.Tab): TabInfo => ({ id: tab.id!, title: tab.title ?? "", url: tab.url ?? "" });

// Some sites use a very large data: address as the icon; those are left out.
const MAX_ICON = 10_000;

/** For "open" and "tabs": with the site's icon, when the tab has one. */
export const withIcon = (tab: chrome.tabs.Tab): TabInfo => ({
  ...toInfo(tab),
  ...(tab.favIconUrl && tab.favIconUrl.length <= MAX_ICON ? { favIconUrl: tab.favIconUrl } : {}),
});

// The tab as it is after an action that may have changed the page.
export const infoNow = async (tabId: number) => toInfo(await chrome.tabs.get(tabId));
