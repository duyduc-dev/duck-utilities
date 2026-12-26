// A question for the chat to ask, when the user is not looking at the tab it is about. The request is
// answered "needs_approval" at once; after a yes, the web app sends it again with the approval's id.

import type { Ask } from "../lib/ask.ts";
import type { ExternalRequest } from "../lib/protocol.ts";

const KEY = "chatApprovals";
const LASTS_MS = 5 * 60_000;
const MAX = 20;

export interface Approval {
  id: string;
  ask: Ask;
  /** In ms since 1970. */
  until: number;
}

interface Stored {
  id: string;
  of: string;
  until: number;
}

export class NeedsApproval extends Error {
  readonly approval: Approval;

  constructor(approval: Approval) {
    super("The user has to approve this in the chat.");
    this.approval = approval;
  }
}

// What the yes was for: the same step, on the same page, sending the same thing.
const what = (request: ExternalRequest, page: { id?: number; url: string }, ask: Ask) =>
  JSON.stringify([request.action, page.id ?? null, page.url, request.index, request.text, request.url, ask.chip, ask.text, ask.where]);

const stored = async (): Promise<Stored[]> =>
  (((await chrome.storage.session.get(KEY))[KEY] as Stored[] | undefined) ?? []).filter((item) => item.until > Date.now());

/** True when the request carries the user's yes for exactly this; it is good for one time. */
export async function redeem(request: ExternalRequest, page: { id?: number; url: string }, ask: Ask) {
  if (typeof request.approval !== "string") return false;
  const all = await stored();
  const found = all.find((item) => item.id === request.approval && item.of === what(request, page, ask));
  if (found) await chrome.storage.session.set({ [KEY]: all.filter((item) => item !== found) });
  return !!found;
}

export async function issue(request: ExternalRequest, page: { id?: number; url: string }, ask: Ask): Promise<never> {
  const approval = { id: crypto.randomUUID(), ask, until: Date.now() + LASTS_MS };
  const entry = { id: approval.id, of: what(request, page, ask), until: approval.until };
  await chrome.storage.session.set({ [KEY]: [...(await stored()), entry].slice(-MAX) });
  throw new NeedsApproval(approval);
}
