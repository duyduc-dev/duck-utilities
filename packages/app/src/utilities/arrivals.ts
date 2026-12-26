/*
 * Which messages arrive in front of the user, and so may fade in: only those this session adds (a message sent, a reply
 * started), never the history of a chat that is opened, and never a row the list mounts again after it was scrolled
 * out of view (the rows are virtualised).
 */
const fresh = new Set<string>();
const played = new Set<string>();

/** A message was just added by this session: its next first mount fades in. */
export function markArrival(id: string) {
  played.delete(id);
  fresh.add(id);
}

/** Whether a row mounting now is the first of a message that just arrived. */
export const isArriving = (id: string) => fresh.has(id) && !played.has(id);

/** The row has been shown: a later mount of the same message does not play again. */
export function markPlayed(id: string) {
  played.add(id);
}
