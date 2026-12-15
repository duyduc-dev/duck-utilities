// Requests from web pages (chrome.runtime.sendMessage(EXTENSION_ID, request)).
import * as actions from "../lib/actions.ts";
import { isAllowedOrigin } from "../lib/config.ts";
import { MAX_URL } from "../lib/protocol.ts";
import type { ExternalRequest, ExternalResult, TabInfo } from "../lib/protocol.ts";
import { defaultTab, isWebUrl, setDefaultTab } from "./tabs.ts";

const toInfo = (tab: chrome.tabs.Tab): TabInfo => ({ id: tab.id!, title: tab.title ?? "", url: tab.url ?? "" });

async function targetTab(request: ExternalRequest, sender: chrome.runtime.MessageSender) {
  if (request.tabId === undefined) {
    const tab = await defaultTab(sender.tab?.id);
    if (!tab) throw new Error("No web page tab is open");
    return tab;
  }
  const tab = Number.isInteger(request.tabId) ? await chrome.tabs.get(request.tabId).catch(() => undefined) : undefined;
  if (!tab) throw new Error("That tab does not exist");
  if (tab.id === sender.tab?.id) throw new Error("Cannot control the tab that sent the request");
  // A tab we opened may still show another extension's page; the action waits for it or re-navigates.
  if (!isWebUrl(tab.url) && !actions.isOurs(tab.id!)) {
    throw new Error(`tab ${tab.id} is ${tab.url || tab.pendingUrl || "empty"}, not a web page`);
  }
  return tab;
}

const OPEN_TIMEOUT_MS = 20000;

// Resolves when the tab has finished loading, or after the cap, whichever comes first.
function loaded(tabId: number) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    const onUpdated = (id: number, change: { status?: string }) => {
      if (id === tabId && change.status === "complete") done();
    };
    const timer = setTimeout(done, OPEN_TIMEOUT_MS);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then((tab) => tab.status === "complete" && done(), done);
  });
}

const GROUP_TITLE = "Duckutils";

// Puts a tab this extension opened into the window's "Duckutils" group (created once, then reused).
// Only cosmetic, so a failure is logged and the open still succeeds.
async function groupTab(tab: chrome.tabs.Tab) {
  try {
    const [existing] = await chrome.tabGroups.query({ title: GROUP_TITLE, windowId: tab.windowId });
    if (existing) {
      await chrome.tabs.group({ tabIds: [tab.id!], groupId: existing.id });
      return;
    }
    const groupId = await chrome.tabs.group({ tabIds: [tab.id!], createProperties: { windowId: tab.windowId } });
    await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: "grey", collapsed: false });
  } catch (error) {
    console.warn("Could not group the tab", error);
  }
}

// Always a new background tab; the sender's own tab is never navigated.
async function open(url: unknown) {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) throw new Error("Only http(s) pages can be opened");
  if (url.length > MAX_URL) throw new Error(`The url is longer than ${MAX_URL} characters`);
  const created = await chrome.tabs.create({ url, active: false });
  actions.expectUrl(created.id!, url);
  await setDefaultTab(created.id!);
  await groupTab(created);
  await loaded(created.id!);
  // "complete" can be reported for a blank or another extension's page first; wait for the real one.
  const end = Date.now() + 8000;
  let tab = await chrome.tabs.get(created.id!);
  let renavigated = false;
  while (!isWebUrl(tab.url) && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    tab = await chrome.tabs.get(created.id!);
    // Another extension took the tab over: send it to the page we were asked for, once.
    if (!isWebUrl(tab.url) && !renavigated && Date.now() > end - 5000) {
      renavigated = true;
      await chrome.tabs.update(created.id!, { url }).catch(() => {});
    }
  }
  return toInfo(tab);
}

function needIndex(request: ExternalRequest) {
  if (!Number.isInteger(request.index) || request.index! < 0) throw new Error("index must be a number from 0");
  return request.index!;
}

async function run(request: ExternalRequest, sender: chrome.runtime.MessageSender): Promise<Omit<ExternalResult, "id" | "ok">> {
  if (request.action === "ping") return { version: chrome.runtime.getManifest().version };
  if (request.action === "tabs") {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    return { tabs: tabs.filter((tab) => tab.id !== undefined && isWebUrl(tab.url)).map((tab) => ({ ...toInfo(tab), active: tab.active })) };
  }

  if (request.action === "open") return { tab: await open(request.url) };

  const tab = await targetTab(request, sender);
  const id = tab.id!;
  const result: Omit<ExternalResult, "id" | "ok"> = { tab: toInfo(tab) };
  switch (request.action) {
    case "screenshot":
      return { ...result, image: `data:image/png;base64,${await actions.screenshot(id)}` };
    case "read":
      return { ...result, text: await actions.read(id) };
    case "list":
      return { ...result, elements: await actions.list(id) };
    case "click":
      await actions.click(id, needIndex(request));
      return result;
    case "type": {
      const index = needIndex(request);
      if (typeof request.text !== "string") throw new Error("text is required");
      await actions.type(id, index, request.text);
      return result;
    }
    default:
      throw new Error("Unknown action");
  }
}

async function answer(request: ExternalRequest, sender: chrome.runtime.MessageSender): Promise<ExternalResult> {
  const id = typeof request?.id === "string" ? request.id : "";
  if (!isAllowedOrigin(sender.origin)) return { id, ok: false, error: "not allowed" };
  try {
    return { id, ok: true, ...(await run(request, sender)) };
  } catch (error) {
    // Send the real message (e.g. Chrome's debugger error), never a generic one.
    const detail = error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error);
    console.warn(`DuckUtils ${request?.action} failed:`, error);
    return { id, ok: false, error: `${request?.action}: ${detail}` };
  }
}

export function listenForPages() {
  chrome.runtime.onMessageExternal.addListener((request, sender, sendResponse) => {
    void answer(request, sender).then(sendResponse);
    return true;
  });
}
