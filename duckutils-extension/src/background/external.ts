// Does what a request asks, whoever sent it: a web page (chrome.runtime.sendMessage(EXTENSION_ID, request))
// or the DuckAI desktop app (see desktop.ts).

import * as actions from "../lib/actions.ts";
import { about, clean, MAX_WHY } from "../lib/ask.ts";
import * as attach from "../lib/attach.ts";
import { CAN_RUN } from "../lib/build.ts";
import { isAllowedOrigin } from "../lib/config.ts";
import * as control from "../lib/control.ts";
import * as controls from "../lib/controls.ts";
import * as indicator from "../lib/indicator.ts";
import type { PageContext } from "../lib/page/context.ts";
import { DEFAULT_HOLD_SECONDS, MAX_HOLD_SECONDS, MAX_SCRIPT, MAX_WAIT_SECONDS } from "../lib/protocol.ts";
import type { ExternalRequest, ExternalResult } from "../lib/protocol.ts";
import { asks, MODES } from "../lib/risk.ts";
import * as session from "../lib/session.ts";
import { TAGS } from "../lib/tags.ts";
import { approveScript } from "./approval.ts";
import { checkUrl, modeOf, needIndex, needSeconds, needTabIds, needText, needTitle } from "./arguments.ts";
import { allow, elementAsk } from "./ask-user.ts";
import * as chat from "./chat-approval.ts";
import { confirm, dismiss } from "./confirm-action.ts";
import * as groups from "./groups.ts";
import { open } from "./open.ts";
import * as reuse from "./reuse.ts";
import { listenForPreviews } from "./stream.ts";
import { infoNow, toInfo, withIcon } from "./tab-info.ts";
import { defaultTab, isWebUrl, setDefaultTab } from "./tabs.ts";

/** Who asks. "web": a page of an allowed origin, in the tab `tabId`. "desktop": the paired app. */
export type Sender = { kind: "web"; tabId?: number } | { kind: "desktop" };

const ownTab = (sender: Sender) => (sender.kind === "web" ? sender.tabId : undefined);

async function targetTab(request: ExternalRequest, sender: Sender) {
  // Never guess which tab to bring up or close.
  if ((request.action === "switch" || request.action === "close") && request.tabId === undefined) {
    throw new Error("tabId is required");
  }
  if (request.tabId === undefined) {
    const tab = await defaultTab(ownTab(sender));
    if (!tab) throw new Error("No web page tab is open");
    return tab;
  }
  const tab = Number.isInteger(request.tabId) ? await chrome.tabs.get(request.tabId).catch(() => undefined) : undefined;
  if (!tab) throw new Error("That tab does not exist");
  if (tab.id === ownTab(sender)) throw new Error("Cannot control the tab that sent the request");
  // A tab we opened may still show another extension's page; the action waits for it or re-navigates.
  // "navigate" is how a tab stuck on such a page gets out; "detach" needs no page.
  const anyPage = ["navigate", "detach", "dismiss", "switch", "close"].includes(request.action);
  if (!anyPage && !isWebUrl(tab.url) && !attach.isOurs(tab.id!)) {
    throw new Error(`tab ${tab.id} is ${tab.url || tab.pendingUrl || "empty"}, not a web page`);
  }
  return tab;
}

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

type Answer = Omit<ExternalResult, "id" | "ok">;

const MAX_RUN_ID = 100;

const MAX_LABEL = 120;

// What reads or changes the page: held while paused, refused once taken over.
const HELD: ExternalRequest["action"][] = [
  "screenshot", "read", "list", "find", "click", "type", "navigate", "back", "wait", "scroll", "press", "attach",
  "hover", "select", "close", "run", "confirm",
];

/** The web app's word on what the bar shows, e.g. while its approval card waits. */
async function setBar(request: ExternalRequest, tabId: number): Promise<Answer> {
  const { state, label = "" } = request;
  if (state !== "working" && state !== "needs_you" && state !== "idle") throw new Error("state must be working, needs_you or idle");
  if (typeof label !== "string" || label.length > MAX_LABEL) throw new Error(`label must be at most ${MAX_LABEL} characters`);
  if (state === "idle") await indicator.bar(tabId, null);
  else {
    await control.admit(tabId, request.runId, false);
    session.checkStopped(tabId);
    await indicator.bar(tabId, { state, label: label.trim() });
  }
  return {};
}

async function run(request: ExternalRequest, sender: Sender): Promise<Answer> {
  if (request.front !== undefined && typeof request.front !== "boolean") throw new Error("front must be true or false");
  if (request.preview !== undefined && typeof request.preview !== "boolean") throw new Error("preview must be true or false");
  if (request.background !== undefined && typeof request.background !== "boolean") throw new Error("background must be true or false");
  const { runId } = request;
  if (runId !== undefined && (typeof runId !== "string" || !runId || runId.length > MAX_RUN_ID)) {
    throw new Error(`runId must be 1 to ${MAX_RUN_ID} characters`);
  }
  if (request.mode !== undefined && !MODES.includes(request.mode)) throw new Error("mode must be manual, auto or full");
  if (request.chatAsk !== undefined && typeof request.chatAsk !== "boolean") throw new Error("chatAsk must be true or false");
  if (request.why !== undefined) {
    if (typeof request.why !== "string") throw new Error("why must be a text");
    request = { ...request, why: clean(request.why.replace(/\s+/g, " "), MAX_WHY) || undefined };
  }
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
    return groups.group(await needTabIds(request, ownTab(sender)), title, ownTab(sender));
  }
  if (request.action === "ungroup_tabs") return groups.ungroup(await needTabIds(request, ownTab(sender)), ownTab(sender));

  const tab = await targetTab(request, sender);
  if (request.action === "bar") return { tab: toInfo(tab), ...(await setBar(request, tab.id!)) };
  const guarded = HELD.includes(request.action);
  if (guarded) {
    await control.admit(tab.id!, runId, false);
    // the live view looks at a paused tab; it only ends with "Take over"
    if (!(request.action === "screenshot" && request.preview)) {
      await session.gate(tab.id!);
      if (request.action !== "confirm") indicator.step(tab.id!, await control.countStep(tab.id!));
    }
  }
  const result = await act(request, tab);
  if (guarded) await session.ensureNotTaken(tab.id!);
  const looked = request.action === "screenshot" && request.preview;
  if (!looked && !LEAVES_GROUPS.includes(request.action)) await groups.adopt(tab.id!);
  return result;
}

// Actions that do not count as working on the tab: it goes away, or nothing was done to the page yet.
const LEAVES_GROUPS: ExternalRequest["action"][] = ["close", "detach", "confirm", "dismiss", "bar"];

async function act(request: ExternalRequest, tab: chrome.tabs.Tab): Promise<Answer> {
  const id = tab.id!;
  // In "manual", the web app has asked about click, type and open itself, and the rest ask here.
  const mode = modeOf(request);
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
      if (asks(mode, "navigate", { url: request.url })) {
        const ask = about(toInfo(tab), "Open another page in this tab?", "open that page", { why: request.why, textLabel: "Address", text: request.url });
        await allow(request, toInfo(tab), ask, request.url);
      }
      await actions.navigate(id, request.url);
      await setDefaultTab(id);
      return { tab: await infoNow(id) };
    case "back":
      if (asks(mode, "back")) await allow(request, toInfo(tab), about(toInfo(tab), "Go back a page?", "go back", { why: request.why }), tab.url ?? "");
      await actions.back(id);
      return { tab: await infoNow(id) };
    case "wait": {
      if (request.seconds === undefined) {
        await session.tagged(id, TAGS.wait, () => actions.waitForPage(id));
        return { tab: await infoNow(id), text: "The page has loaded" };
      }
      const seconds = needSeconds(request.seconds, MAX_WAIT_SECONDS);
      await session.tagged(id, TAGS.wait, () => new Promise((resolve) => setTimeout(resolve, seconds * 1000)));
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
      // only Auto needs to know where the focus is
      const inSearch = mode === "auto" && sends && (await actions.inSearch(id));
      if (asks(mode, "press", { key, inSearch })) {
        const context: PageContext = sends ? await actions.context(id, null) : {};
        const title = context.text ? `Press ${key} to send this?` : `Press ${key}?`;
        const ask = about(toInfo(tab), title, `press ${key}`, { why: request.why, chip: key, where: context.where, textLabel: "About to be sent", text: context.text });
        await allow(request, toInfo(tab), ask, "It acts on what has the focus now, and can send a form.", context);
      }
      await actions.press(id, key);
      return { tab: await infoNow(id), text: `Pressed ${key}` };
    }
    case "attach": {
      const seconds = needSeconds(request.seconds ?? DEFAULT_HOLD_SECONDS, MAX_HOLD_SECONDS);
      await session.hold(id, seconds);
      return { ...result, text: `Debugger attached; it detaches by itself in ${seconds} s` };
    }
    case "detach":
      return { ...result, text: (await session.unhold(id)) ? "Debugger detached" : "This tab was not held" };
    case "hover":
      await actions.hover(id, needIndex(request));
      return result;
    case "select": {
      const index = needIndex(request);
      const option = needText(request);
      if (asks(mode, "select")) {
        const { context, ask } = await elementAsk(request, toInfo(tab), index);
        const chosen = { ...ask, title: "Choose this option?", verb: "choose that option", textLabel: "Option", text: clean(option, 300) };
        await allow(request, toInfo(tab), chosen, option, context);
      }
      return { ...result, text: await actions.select(id, index, option) };
    }
    case "switch":
      await chrome.tabs.update(id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return { ...result, text: "The tab is now in front" };
    case "close":
      // Only what DuckAI opened: closing the user's own tab could lose their work.
      if (!attach.isOurs(id)) throw new Error("Only a tab that DuckAI opened can be closed");
      if (asks(mode, "close")) await allow(request, toInfo(tab), about(toInfo(tab), "Close this tab?", "close the tab", { why: request.why }), tab.url ?? "");
      await chrome.tabs.remove(id);
      attach.forget(id);
      return { ...result, text: "Closed the tab" };
    case "run": {
      // the whole branch, with what it calls, drops out of the store build
      if (!CAN_RUN) throw new Error("Unknown action");
      const code = needText(request);
      if (code.length > MAX_SCRIPT) throw new Error(`The code is longer than ${MAX_SCRIPT} characters`);
      const page = toInfo(tab);
      if (!(await indicator.asking(id, "Run code on this page", () => approveScript(page, code)))) throw new Error("The user did not approve the code. Do not retry.");
      return { ...result, text: await actions.runScript(id, page.url, code) };
    }
    case "confirm":
      // For the web app to put beside its own card; "dismiss" takes it away once answered there.
      return { ...result, text: await confirm(request, toInfo(tab)) };
    case "dismiss":
      await dismiss(request, id);
      return result;
    case "click": {
      const index = needIndex(request);
      if (mode === "auto") {
        const facts = await actions.describe(id, index);
        if (asks(mode, "click", { element: facts })) {
          const { context, ask } = await elementAsk(request, toInfo(tab), index);
          await allow(request, toInfo(tab), ask, facts.name || "An element with no name", context);
        }
      }
      await actions.click(id, index);
      return result;
    }
    case "type": {
      const index = needIndex(request);
      if (typeof request.text !== "string") throw new Error("text is required");
      if (mode !== "manual") {
        const facts = await actions.describe(id, index);
        if (asks(mode, "type", { element: facts, text: request.text })) {
          const { context, ask } = await elementAsk(request, toInfo(tab), index, request.text);
          const detail = facts.secret ? `Into the secret field “${facts.name}”` : `“${request.text}” into “${facts.name}”`;
          await allow(request, toInfo(tab), ask, detail, context);
        }
      }
      await actions.type(id, index, request.text);
      return result;
    }
    default:
      throw new Error("Unknown action");
  }
}

const idOf = (request: ExternalRequest) => (typeof request?.id === "string" ? request.id : "");

/** The one way in: the caller has made sure that the sender may ask. Never rejects. */
export async function handle(request: ExternalRequest, sender: Sender): Promise<ExternalResult> {
  const id = idOf(request);
  try {
    return { id, ok: true, ...(await run(request, sender)) };
  } catch (error) {
    // Send the real message (e.g. Chrome's debugger error), never a generic one.
    const detail = error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error);
    // not a failure: the chat asks and sends it again
    if (error instanceof chat.NeedsApproval) return { id, ok: false, error: "needs_approval", message: error.message, approval: error.approval };
    console.warn(`DuckAI ${request?.action} failed:`, error);
    if (error instanceof control.CodedError) return { id, ok: false, error: error.code, message: error.message };
    return { id, ok: false, error: `${request?.action}: ${detail}` };
  }
}

export function listenForPages() {
  controls.listenForControls();
  listenForPreviews();
  reuse.forgetClosedTabs();
  chrome.runtime.onMessageExternal.addListener((request, sender, sendResponse) => {
    if (!isAllowedOrigin(sender.origin)) return void sendResponse({ id: idOf(request), ok: false, error: "not allowed" });
    void handle(request, { kind: "web", tabId: sender.tab?.id }).then(sendResponse);
    return true;
  });
}
