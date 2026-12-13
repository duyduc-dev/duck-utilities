/*
 * Text that must survive a trip to the sign-in page: what is typed in the box, and a sent message the server
 * has not taken yet. Kept for this tab only, and dropped on sign-out.
 */

type DraftKind = "typed" | "unsent";

const keyOf = (kind: DraftKind) => `duckutils-draft-${kind}`;

export function saveDraft(kind: DraftKind, text: string) {
  try {
    if (text) sessionStorage.setItem(keyOf(kind), text);
    else sessionStorage.removeItem(keyOf(kind));
  } catch {
    // storage can be full or blocked: the draft is then only lost on leaving the page
  }
}

export function readDraft(kind: DraftKind) {
  try {
    return sessionStorage.getItem(keyOf(kind)) ?? "";
  } catch {
    return "";
  }
}

export function clearDrafts() {
  saveDraft("typed", "");
  saveDraft("unsent", "");
}
