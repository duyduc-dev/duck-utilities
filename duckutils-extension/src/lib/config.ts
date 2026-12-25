// Web pages allowed to send requests to the extension (chrome.runtime.sendMessage from the page).
// Used by the manifest (externally_connectable) and by the background check: the DuckAI web app, on the
// local dev server and in production. Every origin listed here can control the user's tabs.
export const ALLOWED_MATCHES = ["http://localhost:5173/*", "https://duckai.asia/*"];

/** "http://localhost:5173/*" -> "http://localhost:5173", the form of MessageSender.origin. */
export const ALLOWED_ORIGINS = ALLOWED_MATCHES.map((match) => match.replace(/\/\*$/, ""));

export const isAllowedOrigin = (origin: string | undefined) => !!origin && ALLOWED_ORIGINS.includes(origin);
