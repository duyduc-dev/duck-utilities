export const MODELS_KEY = ["chat", "models"];
/** Every query of the chats. */
export const CHATS_KEY = ["chat"];
export const LIST_KEY = ["chat", "list"];
export const listKey = (query: string) => [...LIST_KEY, query];
export const chatKey = (id: string) => ["chat", "item", id];
