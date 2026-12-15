/** The Duck extension; the id is fixed by the key in its manifest. */
export const EXTENSION_ID: string =
  import.meta.env?.VITE_DUCK_EXTENSION_ID || "klggplicefmehhpbaclogmkejbhompjb";

/** The browser feature is off unless the build says "true". */
export const isBrowserEnabled = (value: string | undefined = import.meta.env?.VITE_BROWSER_ENABLED) =>
  value === "true";

/** How long the extension has to do one request. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** A ping is answered at once by an extension that is there. */
export const PING_TIMEOUT_MS = 3_000;

/** Where "How to install" leads; empty hides the button. */
export const EXTENSION_INSTALL_URL: string = import.meta.env?.VITE_EXTENSION_INSTALL_URL ?? "";

/** Where the closed hint is remembered. */
export const BROWSER_HINT_KEY = "duckutils.browser.hintClosed";
