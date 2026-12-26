export const LIST_KEY = ["artifact", "list"];
/** The documents linked to a chat, for "In this chat". */
export const CHAT_ARTIFACTS_KEY = ["artifact", "of-chat"];

export const artifactKey = (id: string) => ["artifact", "item", id];
export const listKey = (query: string) => [...LIST_KEY, query];
export const chatsKey = (id: string) => ["artifact", "chats", id];
export const versionsKey = (id: string) => ["artifact", "versions", id];
export const chatArtifactsKey = (chatId: string) => [...CHAT_ARTIFACTS_KEY, chatId];
