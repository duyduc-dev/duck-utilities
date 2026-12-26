// Tab groups, so the user can see which tabs DuckAI works on. Only tabs DuckAI opened or acted on
// are changed, and a tab is never taken out of a group the user made.

const DEFAULT_TITLE = "DuckAI";
const TABS_KEY = "actedTabIds";
const GROUPS_KEY = "ownGroupIds";
export const MAX_GROUP_TITLE = 50;
const NONE = -1; // chrome.tabGroups.TAB_GROUP_ID_NONE

// One change at a time: two tabs grouped at once would each create a "DuckAI" group,
// and the stored lists would overwrite each other.
let last: Promise<unknown> = Promise.resolve();
function queued<T>(job: () => Promise<T>): Promise<T> {
  const next = last.then(job, job);
  last = next.catch(() => {});
  return next;
}

// Kept in session storage because the service worker is stopped when idle.
async function ids(key: string): Promise<number[]> {
  const stored = (await chrome.storage.session.get(key))[key];
  return Array.isArray(stored) ? stored : [];
}

async function addIds(key: string, added: number[]) {
  await chrome.storage.session.set({ [key]: [...new Set([...(await ids(key)), ...added])] });
}

async function titleOf(groupId: number) {
  if (groupId === NONE) return null;
  return (await chrome.tabGroups.get(groupId).catch(() => undefined))?.title || null;
}

/** True for a tab that is in a "DuckAI" group. */
export const inDuckGroup = async (tab: chrome.tabs.Tab) => (await titleOf(tab.groupId ?? NONE)) === DEFAULT_TITLE;

/** True for a group DuckAI made, so its tabs may be moved or ungrouped. */
async function ownGroup(groupId: number) {
  return (await ids(GROUPS_KEY)).includes(groupId) || (await titleOf(groupId)) === DEFAULT_TITLE;
}

/** Puts the tabs into the group with this title in the window, creating it if it is missing. */
async function put(changed: number[], title: string, windowId: number) {
  const tabIds = changed as [number, ...number[]]; // never empty
  const [existing] = (await chrome.tabGroups.query({ windowId })).filter((group) => group.title === title);
  if (existing) {
    await chrome.tabs.group({ tabIds, groupId: existing.id });
    return existing.id;
  }
  const groupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
  await addIds(GROUPS_KEY, [groupId]);
  await chrome.tabGroups.update(groupId, { title, color: "grey", collapsed: false });
  return groupId;
}

/**
 * Records that DuckAI acted on a tab and, the first time, puts it into the "DuckAI" group.
 * Only cosmetic, so it never throws.
 */
export const adopt = (tabId: number) => queued(async () => {
  try {
    if ((await ids(TABS_KEY)).includes(tabId)) return; // so a tab the user took out stays out
    await addIds(TABS_KEY, [tabId]);
    const tab = await chrome.tabs.get(tabId);
    // Grouping a pinned tab would unpin it.
    if (!tab.pinned && (tab.groupId ?? NONE) === NONE) await put([tabId], DEFAULT_TITLE, tab.windowId);
  } catch (error) {
    console.warn("Could not group the tab", error);
  }
});

export interface Skipped {
  tabId: number;
  reason: string;
}

// The tabs that may be changed, and why the others may not.
async function changeable(tabIds: number[], senderTabId: number | undefined) {
  const acted = await ids(TABS_KEY);
  const tabs: chrome.tabs.Tab[] = [];
  const skipped: Skipped[] = [];
  for (const tabId of new Set(tabIds)) {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    const groupId = tab?.groupId ?? NONE;
    const reason = !tab ? "That tab does not exist"
      : tabId === senderTabId ? "It is the tab that sent the request"
      : !acted.includes(tabId) ? "DuckAI has not opened or acted on this tab"
      : tab.pinned ? "It is pinned"
      : groupId !== NONE && !(await ownGroup(groupId)) ? `It is in the user's group “${(await titleOf(groupId)) ?? "(untitled)"}”`
      : undefined;
    if (reason) skipped.push({ tabId, reason });
    else tabs.push(tab!);
  }
  return { tabs, skipped };
}

const why = (skipped: Skipped[]) => skipped.map((item) => `tab ${item.tabId}: ${item.reason}`).join("; ");

export const group = (tabIds: number[], title: string, senderTabId: number | undefined) => queued(async () => {
  const { tabs, skipped } = await changeable(tabIds, senderTabId);
  if (!tabs.length) throw new Error(why(skipped));
  const changed = tabs.map((tab) => tab.id!);
  // The window of the first tab that can be changed; tabs from other windows move there.
  const groupId = await put(changed, title, tabs[0]!.windowId);
  return { groupId, groupTitle: title, tabIds: changed, skipped };
});

export const ungroup = (tabIds: number[], senderTabId: number | undefined) => queued(async () => {
  const { tabs, skipped } = await changeable(tabIds, senderTabId);
  if (!tabs.length) throw new Error(why(skipped));
  const changed = tabs.filter((tab) => (tab.groupId ?? NONE) !== NONE).map((tab) => tab.id!);
  if (changed.length) await chrome.tabs.ungroup(changed as [number, ...number[]]);
  return { tabIds: changed, skipped };
});

/** The group fields of each tab, for the "tabs" answer. */
export async function groupInfo(tab: chrome.tabs.Tab) {
  const groupId = tab.groupId ?? NONE;
  return { groupId, groupTitle: await titleOf(groupId) };
}
