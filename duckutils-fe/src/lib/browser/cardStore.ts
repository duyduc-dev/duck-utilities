import type { SavedBrowserCard } from "./models";

/*
 * The compact browser cards, kept in IndexedDB in this browser only: nothing here is uploaded, and none of
 * it goes to the agent or the server. Every call is best effort: where IndexedDB is not there (a private
 * window) or fails (no room left), it does nothing, and the card is simply not shown after a reload.
 */

const DB_NAME = "duckutils-browser-cards";
const STORE = "cards";
/** The newest cards kept; the older ones are removed. */
export const MAX_SAVED_CARDS = 60;

/** Waits for a request of the database. */
const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Waits for a transaction to be written. */
const committed = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("No IndexedDB"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: "messageId" });
      store.createIndex("chatId", "chatId");
      store.createIndex("savedAt", "savedAt");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Runs one transaction on the store, and closes the database. Resolves to the fallback when anything fails. */
async function inTransaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    const db = await open();
    try {
      const transaction = db.transaction(STORE, mode);
      const result = await work(transaction.objectStore(STORE));
      await committed(transaction);
      return result;
    } finally {
      db.close();
    }
  } catch {
    return fallback;
  }
}

/**
 * Keeps the card. Its larger picture is kept for the newest card of its chat alone, so the earlier cards
 * of the chat lose theirs, and only the newest cards of all are kept.
 */
export function saveCard(card: SavedBrowserCard): Promise<void> {
  return inTransaction(
    "readwrite",
    async (store) => {
      await done(store.put(card));

      if (card.large) {
        const sameChat = await done(store.index("chatId").getAll(card.chatId));
        for (const other of sameChat) {
          if (other.messageId !== card.messageId && other.large) {
            const { large: _large, ...smaller } = other;
            await done(store.put(smaller));
          }
        }
      }

      // the keys of this index are the messages, oldest saved first
      const keys = await done(store.index("savedAt").getAllKeys());
      for (const key of keys.slice(0, Math.max(0, keys.length - MAX_SAVED_CARDS))) {
        await done(store.delete(key));
      }
    },
    undefined,
  );
}

/** The cards kept for a chat. */
export function loadCards(chatId: string): Promise<SavedBrowserCard[]> {
  return inTransaction("readonly", (store) => done(store.index("chatId").getAll(chatId)), []);
}

/** A chat was deleted: its cards go with it. */
export function deleteChatCards(chatId: string): Promise<void> {
  return inTransaction(
    "readwrite",
    async (store) => {
      for (const key of await done(store.index("chatId").getAllKeys(chatId))) {
        await done(store.delete(key));
      }
    },
    undefined,
  );
}

/** The session ended: nothing of the user stays in this browser. */
export function clearCards(): Promise<void> {
  return inTransaction("readwrite", async (store) => void (await done(store.clear())), undefined);
}
