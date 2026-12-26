// The "open" action: a new tab, or the one already opened for this conversation.

import { about } from "../lib/ask.ts";
import * as attach from "../lib/attach.ts";
import * as control from "../lib/control.ts";
import * as indicator from "../lib/indicator.ts";
import type { ExternalRequest } from "../lib/protocol.ts";
import { asks } from "../lib/risk.ts";
import * as session from "../lib/session.ts";
import { TAGS } from "../lib/tags.ts";
import { approveScript } from "./approval.ts";
import { checkUrl, modeOf } from "./arguments.ts";
import * as chat from "./chat-approval.ts";
import * as groups from "./groups.ts";
import * as reuse from "./reuse.ts";
import { withIcon } from "./tab-info.ts";
import { isWebUrl, setDefaultTab } from "./tabs.ts";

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

// Always a new tab, in front unless "background"; the sender's own tab is never navigated, so the chat goes on.
async function openTab(url: string, background: boolean, runId?: string, reuseKey?: string) {
  const created = await chrome.tabs.create({ url, active: !background });
  attach.expectUrl(created.id!, url);
  await setDefaultTab(created.id!);
  if (reuseKey !== undefined) await reuse.rememberTab(reuseKey, created.id!, url);
  await groups.adopt(created.id!);
  await control.admit(created.id!, runId, true);
  indicator.step(created.id!, await control.countStep(created.id!));
  await session.tagged(created.id!, TAGS.open, () => {
    indicator.about(created.id!, new URL(url).host);
    return loaded(created.id!);
  });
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
  await session.ensureNotTaken(created.id!);
  return withIcon(tab);
}

// A tab already opened for this reuseKey and address, as it is: no new tab and no reload.
async function reopen(url: string, background: boolean, reuseKey: string, runId?: string) {
  // Out of the group means the user has taken it over.
  const tab = await reuse.rememberedTab(reuseKey, url, groups.inDuckGroup);
  if (!tab) return undefined;
  await control.admit(tab.id!, runId, true);
  if (!background) {
    await chrome.tabs.update(tab.id!, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  }
  attach.expectUrl(tab.id!, url);
  await setDefaultTab(tab.id!);
  return withIcon(await chrome.tabs.get(tab.id!));
}

// Asks first about an address that could carry data out (Auto) or holds credentials (Auto, Full); a reused tab loads nothing.
export async function open(request: ExternalRequest) {
  const { url, reuseKey } = request;
  const background = request.background === true;
  checkUrl(url);
  const create = async () => {
    // There is no page to ask on yet, so this asks in a window.
    if (asks(modeOf(request), "open", { url })) {
      const page = { title: "A new tab", url };
      const ask = about(page, "Open this address?", "open that address", { why: request.why, textLabel: "Address", text: url });
      if (request.chatAsk) {
        // there is no page to look at yet, so the chat asks
        if (!(await chat.redeem(request, page, ask))) await chat.issue(request, page, ask);
      } else if (!(await approveScript(page, url, ask))) throw new Error("The user did not approve it. Do not retry.");
    }
    return openTab(url, background, request.runId, reuseKey);
  };
  if (reuseKey === undefined) return create();
  if (typeof reuseKey !== "string" || !reuseKey.trim() || reuseKey.length > reuse.MAX_REUSE_KEY) {
    throw new Error(`reuseKey must be 1 to ${reuse.MAX_REUSE_KEY} characters`);
  }
  return reuse.oneAtATime(reuseKey, async () => (await reopen(url, background, reuseKey, request.runId)) ?? create());
}
