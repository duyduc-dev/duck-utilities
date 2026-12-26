// Getting the user's yes: on the page, in the chat or in a DuckAI window.

import * as actions from "../lib/actions.ts";
import { about, clean, clickTitle, sendsText } from "../lib/ask.ts";
import type { Ask } from "../lib/ask.ts";
import * as indicator from "../lib/indicator.ts";
import type { PageContext } from "../lib/page/context.ts";
import type { ExternalRequest, TabInfo } from "../lib/protocol.ts";
import { approveScript } from "./approval.ts";
import * as chat from "./chat-approval.ts";
import { hasPreview } from "./stream.ts";
import { infoNow } from "./tab-info.ts";

const CONFIRM_MS = 15_000;

/** Whether the tab is what the user has in front of them. */
async function isLooking(tabId: number) {
  const tab = await chrome.tabs.get(tabId);
  return tab.active && (await chrome.windows.get(tab.windowId)).focused;
}

// The question goes to the chat; the tab's bar says so too, for a user who goes there.
async function askInChat(request: ExternalRequest, tab: TabInfo, ask: Ask): Promise<never> {
  await indicator.bar(tab.id, { state: "needs_you", label: ask.title });
  return chat.issue(request, tab, ask);
}

/** The user's yes for an action the web app does not ask about; throws on anything else. */
export async function allow(request: ExternalRequest, tab: TabInfo, ask: Ask, detail: string, context?: PageContext) {
  if (request.chatAsk) {
    // the yes from the chat, else the question goes there unless the user is on the tab
    if (await chat.redeem(request, tab, ask)) return void (await indicator.bar(tab.id, null));
    if (!(await isLooking(tab.id))) await askInChat(request, tab, ask);
  }
  // The dialog is on the page, so the page has to be in front. With the preview on, the user's tab is
  // left alone, and a tab they are not looking at is asked about in a window.
  const stays = hasPreview(tab.id) && !(await chrome.tabs.get(tab.id)).active;
  if (!stays) await chrome.tabs.update(tab.id, { active: true });
  const answer = stays ? undefined : await actions.confirm(tab.id, ask, CONFIRM_MS, false, context?.rect);
  // undefined: also e.g. another extension's page, so ask in the chat or a window instead
  if (answer === undefined && request.chatAsk) await askInChat(request, tab, ask);
  const allowed = answer === undefined ? await indicator.asking(tab.id, ask.title, () => approveScript(tab, detail, ask)) : answer === "allowed";
  if (!allowed) throw new Error("The user did not approve it. Do not retry.");
  if ((await infoNow(tab.id)).url !== tab.url) throw new Error("The page changed after the approval; ask again");
}

/** A click or typing on an element of the list, with what would be sent. */
export async function elementAsk(request: ExternalRequest, tab: TabInfo, index: number, typed?: string) {
  const facts = await actions.describe(tab.id, index);
  const context = await actions.context(tab.id, index);
  const name = facts.name || "Unnamed element";
  const rest = { why: request.why, chip: name, where: context.where };
  if (typed === undefined) {
    const text = sendsText(facts.name, facts.submits) ? context.text : undefined;
    const ask = about(tab, clickTitle(facts.name, facts.submits), `click “${clean(name, 40)}”`, { ...rest, textLabel: "About to be sent", text });
    return { facts, context, ask };
  }
  // what goes into a secret field is never shown
  const title = facts.secret ? "Type into a secret field?" : "Type this text?";
  const text = facts.secret ? undefined : typed;
  return { facts, context, ask: about(tab, title, `type into “${clean(name, 40)}”`, { ...rest, textLabel: "Text to type", text }) };
}
