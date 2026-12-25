/** The Duck extension; the id is fixed by the key in its manifest. */
export const EXTENSION_ID: string =
  import.meta.env?.VITE_DUCK_EXTENSION_ID || "klggplicefmehhpbaclogmkejbhompjb";

/**
 * Whether the browser feature is on. "true" or "false" in the build decides; with nothing set (an empty
 * build argument counts as nothing) it is on in a production build and off in development.
 */
export const isBrowserEnabled = (value: string | undefined = import.meta.env?.VITE_BROWSER_ENABLED) => {
  const setting = value?.trim();
  if (!setting) return import.meta.env?.PROD === true;
  return setting === "true";
};

/** How long the extension has to do one request. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** A ping is answered at once by an extension that is there. */
export const PING_TIMEOUT_MS = 3_000;

/** Where "How to install" leads; empty hides the button. */
export const EXTENSION_INSTALL_URL: string = import.meta.env?.VITE_EXTENSION_INSTALL_URL ?? "";

/** How long the page of the controlled tab is asked before the question is asked again. */
export const CONFIRM_SECONDS = 25;

/**
 * Where the extension is installed from.
 * TODO: this is a placeholder with the extension's id; replace it with the real listing once it is published.
 */
export const EXTENSION_STORE_URL =
  "https://chromewebstore.google.com/detail/klggplicefmehhpbaclogmkejbhompjb";

/** Where the closed hint is remembered. */
export const BROWSER_HINT_KEY = "duckutils.browser.hintClosed";
