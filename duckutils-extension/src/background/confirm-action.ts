// "confirm" and "dismiss": the web app's own question, shown on the page beside its card.

import * as actions from "../lib/actions.ts";
import { about } from "../lib/ask.ts";
import type { Ask } from "../lib/ask.ts";
import type { PageContext } from "../lib/page/context.ts";
import { MAX_WAIT_SECONDS } from "../lib/protocol.ts";
import type { ExternalRequest, TabInfo } from "../lib/protocol.ts";
import { needIndex, needSeconds, needText } from "./arguments.ts";
import { elementAsk } from "./ask-user.ts";
import { hasPreview } from "./stream.ts";

// The web app's "confirm" and "dismiss" share the request id before the ":".
const askedBy = (request: ExternalRequest) => request.id.split(":")[0]!;
// Questions already answered in the chat, and the ones that have brought their tab forward once.
const dismissed = new Set<string>();
const shown = new Set<string>();

/** What the user answered on the page; "unanswered" when they did not. */
export async function confirm(request: ExternalRequest, tab: TabInfo) {
  const seconds = needSeconds(request.seconds ?? 20, MAX_WAIT_SECONDS);
  let ask: Ask;
  let context: PageContext = {};
  if (request.index === undefined) {
    ask = about(tab, "Allow DuckAI to do this?", "do that", { why: request.why, textLabel: "What", text: needText(request) });
  } else {
    const typed = typeof request.text === "string" ? request.text : undefined;
    ({ ask, context } = await elementAsk(request, tab, needIndex(request), typed));
  }
  const asked = askedBy(request);
  // Only the first time: asking again must not pull the user back from the chat. Not with the preview
  // on, nor when the web app asks in the chat.
  if (!shown.has(asked) && !dismissed.has(asked) && !hasPreview(tab.id) && !request.chatAsk) {
    shown.add(asked);
    await chrome.tabs.update(tab.id, { active: true });
  }
  const answer = await actions.confirm(tab.id, ask, seconds * 1000, true, context.rect, () => dismissed.has(asked));
  return answer ?? "unanswered";
}

/** Takes the question away, once it is answered in the chat. */
export async function dismiss(request: ExternalRequest, tabId: number) {
  // also stops a "confirm" that has not drawn its question yet
  dismissed.add(askedBy(request));
  await actions.dismiss(tabId);
}
