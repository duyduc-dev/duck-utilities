import { CONFIRM_SECONDS } from "@/lib/browser/constants";
import type {
  BrowserApproval,
  BrowserDecision,
  BrowserRequest,
  BrowserResult,
  BrowserTab,
} from "@/lib/browser/models";

/** What answering a request needs from outside, so it can be tried without a browser. */
export interface BrowserDeps {
  /** Hands the request to the extension; never rejects. */
  run: (request: BrowserRequest) => Promise<BrowserResult>;
  /** Shows the card for a click or typing and waits for the user. */
  ask: (approval: BrowserApproval) => Promise<BrowserDecision>;
  /** Answers the card from outside it, as the user's click would. */
  decide: (id: string, decision: "allow" | "deny") => void;
  /** Whether the user chose auto mode; read for every request. */
  isAuto: () => boolean;
  /** Whether the live view shows the work of this reply, so its tabs need not come to the front. */
  isPreviewing: (messageId: string) => boolean;
  /** Gives the result to the server; a failure here is nobody's to fix. */
  post: (result: BrowserResult) => Promise<unknown>;
  /** The page a step works on, to show beside the step. */
  onPage: (action: BrowserRequest["action"], tab: BrowserTab) => void;
}

export interface BrowserContext {
  chatId: string;
  /** The reply that asked. */
  messageId: string;
}

/** What the model is told when the user said no. */
export const REFUSED = "The user refused"; // i18n-ignore

/** The page a click or typing is about, for the card: the tab asked for, else the one in front. */
async function titleOf(request: BrowserRequest, deps: BrowserDeps, auto: boolean) {
  const { tabs } = await deps.run({ id: `${request.id}:tabs`, action: "tabs", auto });
  const tab =
    tabs?.find((item) => item.id === request.tabId) ??
    (request.tabId === undefined ? tabs?.find((item) => item.active) : undefined);
  return tab?.title ?? "";
}

/** Only this page asks the extension to confirm or dismiss; a request from the stream never may. */
const PAGE_ONLY = ["confirm", "dismiss"]; // i18n-ignore

/** What the model is told when it asks for something only the page may ask. */
const NOT_ALLOWED = "This request is not allowed"; // i18n-ignore

/**
 * Does what the assistant asked in the user's browser and gives the result back. Reading goes at once. In
 * manual mode a click, typing or opening waits for the user, who can answer on the card or, for a click
 * and typing, on the page itself; in auto mode it goes at once and the extension asks about risky steps.
 * Nothing of the result is kept here: it goes to the server and is gone.
 */
export async function answerBrowserRequest(
  incoming: BrowserRequest,
  { chatId, messageId }: BrowserContext,
  deps: BrowserDeps,
) {
  if (PAGE_ONLY.includes(incoming.action)) {
    await deps.post({ id: incoming.id, ok: false, error: NOT_ALLOWED });
    return;
  }

  // the setting is the user's: whatever the stream carried for it is dropped
  const auto = deps.isAuto();
  // "preview" is the card's own: a request from the stream never has it
  const request: BrowserRequest = { ...incoming, auto, preview: undefined };
  const { action } = request;

  // the user watches the work in the chat: no tab comes to the front by itself, and a new one opens behind
  // (whatever the agent sent for "background" is dropped); without the live view the work stays in sight
  request.background = undefined;
  if (deps.isPreviewing(messageId)) {
    request.front = undefined;
    if (action === "open") request.background = true;
  }

  // what changes a page asks in manual mode; scrolling, waiting, finding, going back and holding the tab do
  // not, and in auto mode the extension itself asks about the risky ones
  const needsCard =
    action === "click" ||
    action === "type" ||
    action === "open" ||
    action === "navigate" ||
    action === "press";

  if (!auto && needsCard) {
    // an address is the whole subject of these two: there is no page to name or to ask on yet
    const isAddress = action === "open" || action === "navigate";
    const title = isAddress ? "" : await titleOf(request, deps, auto);

    // only a click and typing are asked on the page too, as they name an element of it
    const isAskedOnPage = action === "click" || action === "type";

    // is the card still waiting; a late answer from the page is ignored once it is not
    let isCardOpen = true;

    // asks on the page too, again and again, until one of the two places is answered
    async function askOnPage() {
      while (isCardOpen) {
        const answer = await deps.run({
          id: `${request.id}:confirm`,
          action: "confirm",
          tabId: request.tabId,
          index: request.index,
          text: action === "type" ? request.text : undefined,
          seconds: CONFIRM_SECONDS,
          auto,
        });
        if (!isCardOpen) return;

        // an old extension, or Stop: the card goes on alone
        if (!answer.ok) return;

        if (answer.text === "allowed" || answer.text === "denied") {
          deps.decide(request.id, answer.text === "allowed" ? "allow" : "deny");
          return;
        }

        // not "unanswered" either: nothing to ask again
        if (answer.text !== "unanswered") return;
      }
    }
    if (isAskedOnPage) void askOnPage();

    const decision = await deps.ask({
      id: request.id,
      chatId,
      messageId,
      action,
      number: isAddress || action === "press" ? 0 : (request.index ?? 0) + 1,
      text: request.text,
      url: request.url,
      title,
    });
    isCardOpen = false;

    // the question on the page goes away before anything runs
    if (isAskedOnPage) {
      await deps.run({ id: `${request.id}:dismiss`, action: "dismiss", tabId: request.tabId, auto });
    }

    // the run ended while the card was open: there is nobody to answer
    if (decision === "gone") return;
    if (decision === "deny") {
      await deps.post({ id: request.id, ok: false, error: REFUSED });
      return;
    }
  }

  const result = await deps.run(request);
  if (result.tab) deps.onPage(action, result.tab);
  await deps.post(result);
}
