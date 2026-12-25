// Requests from web pages (chrome.runtime.sendMessage(EXTENSION_ID, request)).
import * as actions from "../lib/actions.ts";
import { CAN_RUN } from "../lib/build.ts";
import { approveScript } from "./approval.ts";
import { isAllowedOrigin } from "../lib/config.ts";
import { DEFAULT_HOLD_SECONDS, MAX_HOLD_SECONDS, MAX_SCRIPT, MAX_URL, MAX_WAIT_SECONDS } from "../lib/protocol.ts";
import type { ExternalRequest, ExternalResult, TabInfo } from "../lib/protocol.ts";
import { riskyAddress, riskyClick, riskyType } from "../lib/risk.ts";
import { defaultTab, isWebUrl, setDefaultTab } from "./tabs.ts";

const toInfo = (tab: chrome.tabs.Tab): TabInfo => ({ id: tab.id!, title: tab.title ?? "", url: tab.url ?? "" });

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

const GROUP_TITLE = "DuckAI";

// Puts a tab this extension opened into the window's "DuckAI" group (created once, then reused).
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

function checkUrl(url: unknown): asserts url is string {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) throw new Error("Only http(s) pages can be opened");
  if (url.length > MAX_URL) throw new Error(`The url is longer than ${MAX_URL} characters`);
}

// Always a new tab, brought to the front; the sender's own tab is never navigated, so the chat goes on.
async function open(url: unknown) {
  checkUrl(url);
  const created = await chrome.tabs.create({ url, active: true });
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

const CONFIRM_MS = 15_000;

// The web app's "confirm" and "dismiss" share the request id before the ":".
const askedBy = (request: ExternalRequest) => request.id.split(":")[0]!;
// Questions already answered in the chat, and the ones that have brought their tab forward once.
const dismissed = new Set<string>();
const shown = new Set<string>();

/** The user's yes for an action the web app does not ask about; throws on anything else. */
async function allow(tab: TabInfo, question: string, detail: string) {
  // The dialog is on the page, so the page has to be in front.
  await chrome.tabs.update(tab.id, { active: true });
  const answer = await actions.confirm(tab.id, question, detail, CONFIRM_MS);
  // undefined: e.g. another extension's page, so ask in a window instead
  const allowed = answer === undefined ? await approveScript(tab, detail, question) : answer === "allowed";
  if (!allowed) throw new Error("The user did not approve it. Do not retry.");
  if ((await infoNow(tab.id)).url !== tab.url) throw new Error("The page changed after the approval; ask again");
}

async function run(request: ExternalRequest, sender: chrome.runtime.MessageSender): Promise<Omit<ExternalResult, "id" | "ok">> {
  if (request.action === "ping") return { version: chrome.runtime.getManifest().version };
  if (request.action === "tabs") {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    return { tabs: tabs.filter((tab) => tab.id !== undefined && isWebUrl(tab.url)).map((tab) => ({ ...toInfo(tab), active: tab.active })) };
  }

  if (request.action === "open") {
    checkUrl(request.url);
    // There is no page to ask on yet, so this asks in a window.
    if (request.auto === true && riskyAddress(request.url)) {
      const page = { title: "A new tab", url: request.url };
      if (!(await approveScript(page, request.url, "Allow DuckAI to open this address?"))) throw new Error("The user did not approve it. Do not retry.");
    }
    return { tab: await open(request.url) };
  }

  const tab = await targetTab(request, sender);
  const id = tab.id!;
  // Without "auto", the web app has asked about click, type and open itself, and the rest ask here.
  const auto = request.auto === true;
  const result: Omit<ExternalResult, "id" | "ok"> = { tab: toInfo(tab) };
  switch (request.action) {
    case "screenshot":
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
        await actions.waitForPage(id);
        return { tab: await infoNow(id), text: "The page has loaded" };
      }
      const seconds = needSeconds(request.seconds, MAX_WAIT_SECONDS);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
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
      // Only the first time: asking again must not pull the user back from the chat.
      if (!shown.has(asked) && !dismissed.has(asked)) {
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
  chrome.runtime.onMessageExternal.addListener((request, sender, sendResponse) => {
    void answer(request, sender).then(sendResponse);
    return true;
  });
}
