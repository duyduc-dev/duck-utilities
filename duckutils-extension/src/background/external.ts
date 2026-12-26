// Requests from web pages (chrome.runtime.sendMessage(EXTENSION_ID, request)).
import * as actions from "../lib/actions.ts";
import { CAN_RUN } from "../lib/build.ts";
import { approveScript } from "./approval.ts";
import * as groups from "./groups.ts";
import * as reuse from "./reuse.ts";
import { hasPreview, listenForPreviews } from "./stream.ts";
import { isAllowedOrigin } from "../lib/config.ts";
import { DEFAULT_HOLD_SECONDS, MAX_HOLD_SECONDS, MAX_SCRIPT, MAX_URL, MAX_WAIT_SECONDS } from "../lib/protocol.ts";
import type { ExternalRequest, ExternalResult, TabInfo } from "../lib/protocol.ts";
import { TAGS } from "../lib/tags.ts";
import { riskyAddress, riskyClick, riskyType } from "../lib/risk.ts";
import { defaultTab, isWebUrl, setDefaultTab } from "./tabs.ts";

const toInfo = (tab: chrome.tabs.Tab): TabInfo => ({ id: tab.id!, title: tab.title ?? "", url: tab.url ?? "" });

// Some sites use a very large data: address as the icon; those are left out.
const MAX_ICON = 10_000;
/** For "open" and "tabs": with the site's icon, when the tab has one. */
const withIcon = (tab: chrome.tabs.Tab): TabInfo => ({
  ...toInfo(tab),
  ...(tab.favIconUrl && tab.favIconUrl.length <= MAX_ICON ? { favIconUrl: tab.favIconUrl } : {}),
});

async function targetTab(request: ExternalRequest, sender: chrome.runtime.MessageSender) {
  // Never guess which tab to bring up or close.
  if ((request.action === "switch" || request.action === "close") && request.tabId === undefined) {
    throw new Error("tabId is required");
  }
  if (request.tabId === undefined) {
    const tab = await defaultTab(sender.tab?.id);
    if (!tab) throw new Error("No web page tab is open");
    return tab;
  }
  const tab = Number.isInteger(request.tabId) ? await chrome.tabs.get(request.tabId).catch(() => undefined) : undefined;
  if (!tab) throw new Error("That tab does not exist");
  if (tab.id === sender.tab?.id) throw new Error("Cannot control the tab that sent the request");
  // A tab we opened may still show another extension's page; the action waits for it or re-navigates.
  // "navigate" is how a tab stuck on such a page gets out; "detach" needs no page.
  const anyPage = ["navigate", "detach", "dismiss", "switch", "close"].includes(request.action);
  if (!anyPage && !isWebUrl(tab.url) && !actions.isOurs(tab.id!)) {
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

function checkUrl(url: unknown): asserts url is string {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) throw new Error("Only http(s) pages can be opened");
  if (url.length > MAX_URL) throw new Error(`The url is longer than ${MAX_URL} characters`);
}

// Always a new tab, in front unless "background"; the sender's own tab is never navigated, so the chat goes on.
async function openTab(url: string, background: boolean, reuseKey?: string) {
  const created = await chrome.tabs.create({ url, active: !background });
  actions.expectUrl(created.id!, url);
  await setDefaultTab(created.id!);
  if (reuseKey !== undefined) await reuse.rememberTab(reuseKey, created.id!, url);
  await groups.adopt(created.id!);
  await actions.tagged(created.id!, TAGS.open, () => loaded(created.id!));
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
  return withIcon(tab);
}

// A tab already opened for this reuseKey and address, as it is: no new tab and no reload.
async function reopen(url: string, background: boolean, reuseKey: string) {
  // Out of the group means the user has taken it over.
  const tab = await reuse.rememberedTab(reuseKey, url, groups.inDuckGroup);
  if (!tab) return undefined;
  if (!background) {
    await chrome.tabs.update(tab.id!, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  }
  actions.expectUrl(tab.id!, url);
  await setDefaultTab(tab.id!);
  return withIcon(await chrome.tabs.get(tab.id!));
}

// Asks first in Auto mode about an address that could carry data out; a reused tab loads nothing.
async function open(request: ExternalRequest) {
  const { url, reuseKey } = request;
  const background = request.background === true;
  checkUrl(url);
  const create = async () => {
    // There is no page to ask on yet, so this asks in a window.
    if (request.auto === true && riskyAddress(url)) {
      const page = { title: "A new tab", url };
      if (!(await approveScript(page, url, "Allow DuckAI to open this address?"))) throw new Error("The user did not approve it. Do not retry.");
    }
    return openTab(url, background, reuseKey);
  };
  if (reuseKey === undefined) return create();
  if (typeof reuseKey !== "string" || !reuseKey.trim() || reuseKey.length > reuse.MAX_REUSE_KEY) {
    throw new Error(`reuseKey must be 1 to ${reuse.MAX_REUSE_KEY} characters`);
  }
  return reuse.oneAtATime(reuseKey, async () => (await reopen(url, background, reuseKey)) ?? create());
}

function needIndex(request: ExternalRequest) {
  if (!Number.isInteger(request.index) || request.index! < 0) throw new Error("index must be a number from 0");
  return request.index!;
}

// Which tabs "group_tabs" and "ungroup_tabs" are about.
async function needTabIds(request: ExternalRequest, sender: chrome.runtime.MessageSender) {
  const given: unknown = request.tabIds ?? (request.tabId === undefined ? undefined : [request.tabId]);
  if (given === undefined) {
    const tab = await defaultTab(sender.tab?.id);
    if (!tab) throw new Error("No web page tab is open");
    return [tab.id!];
  }
  if (!Array.isArray(given) || !given.length || !given.every((id) => Number.isInteger(id) && id >= 0)) {
    throw new Error("tabIds must be a list of tab ids");
  }
  return given as number[];
}

function needTitle(value: unknown = "DuckAI") {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > groups.MAX_GROUP_TITLE) throw new Error(`title must be 1 to ${groups.MAX_GROUP_TITLE} characters`);
  return title;
}

function needSeconds(value: unknown, max: number) {
  if (typeof value !== "number" || !(value >= 1 && value <= max)) throw new Error(`seconds must be from 1 to ${max}`);
  return value;
}

function needText(request: ExternalRequest) {
  if (typeof request.text !== "string" || !request.text.trim()) throw new Error("text is required");
  return request.text;
}

// The tab as it is after an action that may have changed the page.
const infoNow = async (tabId: number) => toInfo(await chrome.tabs.get(tabId));

// The actions that change what is on the page, so "front" applies to them.
const ACTS: ExternalRequest["action"][] = ["click", "type", "select", "press", "scroll", "hover", "navigate", "back", "run"];

// So the user sees the work. Only cosmetic, so a failure is logged and the action goes on.
async function bringToFront(tab: chrome.tabs.Tab) {
  if (tab.active) return;
  try {
    await chrome.tabs.update(tab.id!, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch (error) {
    console.warn("Could not bring the tab to the front", error);
  }
}

const CONFIRM_MS = 15_000;

// The web app's "confirm" and "dismiss" share the request id before the ":".
const askedBy = (request: ExternalRequest) => request.id.split(":")[0]!;
// Questions already answered in the chat, and the ones that have brought their tab forward once.
const dismissed = new Set<string>();
const shown = new Set<string>();

/** The user's yes for an action the web app does not ask about; throws on anything else. */
async function allow(tab: TabInfo, question: string, detail: string) {
  // The dialog is on the page, so the page has to be in front. With the preview on, the user's tab is
  // left alone, and a tab they are not looking at is asked about in a window.
  const stays = hasPreview(tab.id) && !(await chrome.tabs.get(tab.id)).active;
  if (!stays) await chrome.tabs.update(tab.id, { active: true });
  const answer = stays ? undefined : await actions.confirm(tab.id, question, detail, CONFIRM_MS);
  // undefined: also e.g. another extension's page, so ask in a window instead
  const allowed = answer === undefined ? await approveScript(tab, detail, question) : answer === "allowed";
  if (!allowed) throw new Error("The user did not approve it. Do not retry.");
  if ((await infoNow(tab.id)).url !== tab.url) throw new Error("The page changed after the approval; ask again");
}

type Answer = Omit<ExternalResult, "id" | "ok">;

async function run(request: ExternalRequest, sender: chrome.runtime.MessageSender): Promise<Answer> {
  if (request.front !== undefined && typeof request.front !== "boolean") throw new Error("front must be true or false");
  if (request.preview !== undefined && typeof request.preview !== "boolean") throw new Error("preview must be true or false");
  if (request.background !== undefined && typeof request.background !== "boolean") throw new Error("background must be true or false");
  if (request.action === "ping") return { version: chrome.runtime.getManifest().version };
  if (request.action === "tabs") {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const web = tabs.filter((tab) => tab.id !== undefined && isWebUrl(tab.url));
    return {
      tabs: await Promise.all(web.map(async (tab) => ({
        ...withIcon(tab), active: tab.active, windowId: tab.windowId, ...(await groups.groupInfo(tab)),
      }))),
    };
  }

  if (request.action === "open") return { tab: await open(request) };

  // Cosmetic, so neither asks.
  if (request.action === "group_tabs") {
    const title = needTitle(request.title);
    return groups.group(await needTabIds(request, sender), title, sender.tab?.id);
  }
  if (request.action === "ungroup_tabs") return groups.ungroup(await needTabIds(request, sender), sender.tab?.id);

  const tab = await targetTab(request, sender);
  const result = await act(request, tab);
  const looked = request.action === "screenshot" && request.preview;
  if (!looked && !LEAVES_GROUPS.includes(request.action)) await groups.adopt(tab.id!);
  return result;
}

// Actions that do not count as working on the tab: it goes away, or nothing was done to the page yet.
const LEAVES_GROUPS: ExternalRequest["action"][] = ["close", "detach", "confirm", "dismiss"];

async function act(request: ExternalRequest, tab: chrome.tabs.Tab): Promise<Answer> {
  const id = tab.id!;
  // Without "auto", the web app has asked about click, type and open itself, and the rest ask here.
  const auto = request.auto === true;
  const result: Answer = { tab: toInfo(tab) };
  if (request.front && ACTS.includes(request.action) && (request.action !== "run" || CAN_RUN)) await bringToFront(tab);
  switch (request.action) {
    case "screenshot":
      if (request.preview) return { ...result, image: `data:image/jpeg;base64,${await actions.preview(id)}` };
      return { ...result, image: `data:image/png;base64,${await actions.screenshot(id)}` };
    case "read":
      return { ...result, text: await actions.read(id) };
    case "list":
      return { ...result, elements: await actions.list(id) };
    case "find":
      return { ...result, elements: await actions.list(id, needText(request)) };
    case "navigate":
      checkUrl(request.url);
      if (!auto || riskyAddress(request.url)) await allow(toInfo(tab), "Allow DuckAI to open another page in this tab?", request.url);
      await actions.navigate(id, request.url);
      await setDefaultTab(id);
      return { tab: await infoNow(id) };
    case "back":
      if (!auto) await allow(toInfo(tab), "Allow DuckAI to go back a page?", tab.url ?? "");
      await actions.back(id);
      return { tab: await infoNow(id) };
    case "wait": {
      if (request.seconds === undefined) {
        await actions.tagged(id, TAGS.wait, () => actions.waitForPage(id));
        return { tab: await infoNow(id), text: "The page has loaded" };
      }
      const seconds = needSeconds(request.seconds, MAX_WAIT_SECONDS);
      await actions.tagged(id, TAGS.wait, () => new Promise((resolve) => setTimeout(resolve, seconds * 1000)));
      return { tab: await infoNow(id), text: `Waited ${seconds} s` };
    }
    case "scroll": {
      const direction = request.text ?? "down";
      if (direction !== "up" && direction !== "down" && direction !== "top" && direction !== "bottom") {
        throw new Error("text must be up, down, top or bottom");
      }
      return { ...result, text: await actions.scroll(id, direction) };
    }
    case "press": {
      const key = request.text === " " ? "Space" : needText(request);
      if (!actions.KEY_NAMES.includes(key)) throw new Error(`text must be one of ${actions.KEY_NAMES.join(", ")}`);
      const sends = key === "Enter" || key === "Space";
      if (!auto || (sends && !(await actions.inSearch(id)))) {
        await allow(toInfo(tab), `Allow DuckAI to press ${key}?`, "It acts on what has the focus now, and can send a form.");
      }
      await actions.press(id, key);
      return { tab: await infoNow(id), text: `Pressed ${key}` };
    }
    case "attach": {
      const seconds = needSeconds(request.seconds ?? DEFAULT_HOLD_SECONDS, MAX_HOLD_SECONDS);
      await actions.hold(id, seconds);
      return { ...result, text: `Debugger attached; it detaches by itself in ${seconds} s` };
    }
    case "detach":
      return { ...result, text: (await actions.unhold(id)) ? "Debugger detached" : "This tab was not held" };
    case "hover":
      await actions.hover(id, needIndex(request));
      return result;
    case "select": {
      const index = needIndex(request);
      const option = needText(request);
      if (!auto) await allow(toInfo(tab), "Allow DuckAI to choose from a dropdown?", option);
      return { ...result, text: await actions.select(id, index, option) };
    }
    case "switch":
      await chrome.tabs.update(id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return { ...result, text: "The tab is now in front" };
    case "close":
      // Only what DuckAI opened: closing the user's own tab could lose their work.
      if (!actions.isOurs(id)) throw new Error("Only a tab that DuckAI opened can be closed");
      if (!auto) await allow(toInfo(tab), "Allow DuckAI to close this tab?", tab.url ?? "");
      await chrome.tabs.remove(id);
      actions.forget(id);
      return { ...result, text: "Closed the tab" };
    case "run": {
      // the whole branch, with what it calls, drops out of the store build
      if (!CAN_RUN) throw new Error("Unknown action");
      const code = needText(request);
      if (code.length > MAX_SCRIPT) throw new Error(`The code is longer than ${MAX_SCRIPT} characters`);
      const page = toInfo(tab);
      if (!(await approveScript(page, code))) throw new Error("The user did not approve the code. Do not retry.");
      return { ...result, text: await actions.runScript(id, page.url, code) };
    }
    case "confirm": {
      // For the web app to put beside its own card; "dismiss" takes it away once answered there.
      const seconds = needSeconds(request.seconds ?? 20, MAX_WAIT_SECONDS);
      let detail: string;
      if (request.index === undefined) detail = needText(request);
      else {
        const { name } = await actions.describe(id, needIndex(request));
        const target = name ? `“${name}”` : "an element with no name";
        detail = typeof request.text === "string" ? `Type “${request.text}” into ${target}` : `Click ${target}`;
      }
      const asked = askedBy(request);
      // Only the first time: asking again must not pull the user back from the chat. Not with the preview on.
      if (!shown.has(asked) && !dismissed.has(asked) && !hasPreview(id)) {
        shown.add(asked);
        await chrome.tabs.update(id, { active: true });
      }
      const answer = await actions.confirm(id, "Allow DuckAI to do this?", detail, seconds * 1000, () => dismissed.has(asked));
      return { ...result, text: answer ?? "unanswered" };
    }
    case "dismiss":
      // also stops a "confirm" that has not drawn its question yet
      dismissed.add(askedBy(request));
      await actions.dismiss(id);
      return result;
    case "click": {
      const index = needIndex(request);
      if (auto) {
        const facts = await actions.describe(id, index);
        if (riskyClick(facts)) await allow(toInfo(tab), "Allow DuckAI to click this?", facts.name || "An element with no name");
      }
      await actions.click(id, index);
      return result;
    }
    case "type": {
      const index = needIndex(request);
      if (typeof request.text !== "string") throw new Error("text is required");
      if (auto) {
        const facts = await actions.describe(id, index);
        const detail = facts.secret ? `Into the secret field “${facts.name}”` : `“${request.text}” into “${facts.name}”`;
        if (riskyType(facts, request.text)) await allow(toInfo(tab), "Allow DuckAI to type this?", detail);
      }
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
    console.warn(`DuckAI ${request?.action} failed:`, error);
    return { id, ok: false, error: `${request?.action}: ${detail}` };
  }
}

export function listenForPages() {
  listenForPreviews();
  reuse.forgetClosedTabs();
  chrome.runtime.onMessageExternal.addListener((request, sender, sendResponse) => {
    void answer(request, sender).then(sendResponse);
    return true;
  });
}
