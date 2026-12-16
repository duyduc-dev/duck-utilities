// No `@/` imports here: node runs the test of this file.

/** What the notice needs of a storage; `window.localStorage` fits. */
export interface NoticeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SEEN = "1";

/** One key per user: the flags depend on the user, and two users can share a browser. */
const keyOf = (userId: string) => `duckutils:herdr-notice:${userId}`;

/**
 * Remembers which users have seen the Claude welcome notice. The storage is given as a function,
 * because even reaching `localStorage` can throw (private mode); a storage that fails means the
 * notice is shown again next time, which is fine.
 */
export function createHerdrNotice(getStorage: () => NoticeStorage) {
  function hasSeen(userId: string): boolean {
    // no user, nothing to remember it for, so nothing to show
    if (!userId) return true;
    try {
      return getStorage().getItem(keyOf(userId)) === SEEN;
    } catch {
      return false;
    }
  }

  function markSeen(userId: string): void {
    if (!userId) return;
    try {
      getStorage().setItem(keyOf(userId), SEEN);
    } catch {
      // private mode or a full storage: the notice comes again next time
    }
  }

  return { hasSeen, markSeen };
}
