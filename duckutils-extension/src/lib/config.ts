// Web pages allowed to send requests to the extension (chrome.runtime.sendMessage from the page).
// Used by the manifest (externally_connectable) and by the background check. Add the production
// origin of the Duck web app here.
export const ALLOWED_MATCHES = ["http://localhost:5173/*"];

/** "http://localhost:5173/*" -> "http://localhost:5173", the form of MessageSender.origin. */
export const ALLOWED_ORIGINS = ALLOWED_MATCHES.map((match) => match.replace(/\/\*$/, ""));

export const isAllowedOrigin = (origin: string | undefined) => !!origin && ALLOWED_ORIGINS.includes(origin);
