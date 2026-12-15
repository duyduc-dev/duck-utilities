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
async function titleOf(request: BrowserRequest, deps: BrowserDeps) {
  const { tabs } = await deps.run({ id: `${request.id}:tabs`, action: "tabs" });
  const tab =
    tabs?.find((item) => item.id === request.tabId) ??
    (request.tabId === undefined ? tabs?.find((item) => item.active) : undefined);
  return tab?.title ?? "";
}

/**
 * Does what the assistant asked in the user's browser and gives the result back. Reading goes at once; a
 * click or typing waits for the user. Nothing of the result is kept here: it goes to the server and is gone.
 */
export async function answerBrowserRequest(
  request: BrowserRequest,
  { chatId, messageId }: BrowserContext,
  deps: BrowserDeps,
) {
  const { action } = request;

  if (action === "click" || action === "type" || action === "open") {
    const decision = await deps.ask({
      id: request.id,
      chatId,
      messageId,
      action,
      number: (request.index ?? 0) + 1,
      text: request.text,
      url: request.url,
      // opening makes a new tab: there is no page to name yet
      title: action === "open" ? "" : await titleOf(request, deps),
    });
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
