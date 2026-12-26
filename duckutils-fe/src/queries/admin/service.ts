export const ADMIN_KEY = ["admin"];
export const USERS_KEY = [...ADMIN_KEY, "users"];
export const userKey = (id: string) => [...ADMIN_KEY, "user", id];
export const userChatsKey = (id: string) => [...ADMIN_KEY, "user-chats", id];
export const chatKey = (id: string) => [...ADMIN_KEY, "chat", id];
export const USAGE_SETTINGS_KEY = [...ADMIN_KEY, "usage-settings"];
export const USAGE_USERS_KEY = [...ADMIN_KEY, "usage-users"];
export const FEATURE_FLAGS_KEY = [...ADMIN_KEY, "feature-flags"];
export const SERVER_HEALTH_KEY = [...ADMIN_KEY, "server-health"];

/** How often the state of the server is read again; not while the page is hidden. */
export const SERVER_REFRESH_MS = 10_000;

/** How often what shows who is online is read again; not while the page is hidden. */
export const ONLINE_REFRESH_MS = 30_000;
