/** The extension as the Chrome Web Store published it. */
const STORE_EXTENSION_ID = "fmpphmckdpfcaiomopjdollfbfcedcep";

/** The extension loaded unpacked, for development; the id is fixed by the key in its manifest. */
const DEV_EXTENSION_ID = "klggplicefmehhpbaclogmkejbhompjb";

/**
 * The ids the extension may have, in the order they are tried: the build's override if set, then the
 * store's, then the development one. Whichever is installed answers.
 */
export const EXTENSION_IDS: readonly string[] = [
  ...new Set(
    [import.meta.env?.VITE_DUCK_EXTENSION_ID?.trim(), STORE_EXTENSION_ID, DEV_EXTENSION_ID].filter(
      (id): id is string => !!id,
    ),
  ),
];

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

/** Where the extension is installed from. */
export const EXTENSION_STORE_URL =
  "https://chromewebstore.google.com/detail/fmpphmckdpfcaiomopjdollfbfcedcep";

/** Where the closed hint is remembered. */
export const BROWSER_HINT_KEY = "duckutils.browser.hintClosed";
