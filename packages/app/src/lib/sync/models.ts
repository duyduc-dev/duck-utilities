import type { ChatMessage } from "@/api/chat/models";

/** What the server says: a chat (null: only the list of chats) is not what a tab may be showing. */
export interface ChatNotice {
  type: "changed" | "deleted";
  conversationId: string | null;
}

/** What the tab receiving a reply passes to the other tabs. */
export type Relay =
  /** The reply as it is now, with the message it answers; `after` is the one before them. */
  | { kind: "reply"; chatId: string; after: string | null; messages: ChatMessage[] }
  /** Nothing more will be passed on for this reply: the saved chat is the place to look. */
  | { kind: "end"; chatId: string; replyId: string };

/** `scope` names the account a message belongs to; it is never handed to a tab of another. */
export type TabMessage =
  | { type: "join"; scope: string; token: string; apiUrl: string }
  | { type: "leave" }
  | { type: "relay"; scope: string; relay: Relay };

export type HubMessage =
  | { type: "notice"; scope: string; notice: ChatNotice }
  /** The connection is back: notices may have been missed. */
  | { type: "reconnected"; scope: string }
  /** The server refused this token. */
  | { type: "expired"; scope: string; token: string }
  | { type: "relay"; scope: string; relay: Relay };

/** What a tab holds of its line to the hub. */
export interface SyncClient {
  post: (message: TabMessage) => void;
  /** Returns what stops listening. */
  listen: (listener: (message: HubMessage) => void) => () => void;
}

/** One account's event stream. */
export interface SyncConnection {
  /** A token of the same account: the one that lasts longest is kept. */
  use: (next: string) => void;
  wake: () => void;
  close: () => void;
}
