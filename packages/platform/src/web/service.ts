import type { AxiosResponse } from "axios";

export const AUTH_STORAGE_KEY = "duckutils-auth";

/** Response headers with their names in lower case and plain text values. */
export function toHeaders(headers: AxiosResponse["headers"]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && value !== null) result[name.toLowerCase()] = String(value);
  }
  return result;
}

/**
 * Whether the browser feature is on. "true" or "false" decides; with nothing set (an empty build argument counts as
 * nothing) it is on in a production build and off in development.
 */
export function isBrowserFeatureOn(value: string | undefined, isProduction: boolean): boolean {
  const setting = value?.trim();
  if (!setting) return isProduction;
  return setting === "true";
}

/** Whether a failure is the one a cancelled call raises. */
export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** The extension as the Chrome Web Store published it. */
const STORE_EXTENSION_ID = "fmpphmckdpfcaiomopjdollfbfcedcep";

/** The extension loaded unpacked, for development; the id is fixed by the key in its manifest. */
const DEV_EXTENSION_ID = "klggplicefmehhpbaclogmkejbhompjb";

/** How long the extension has to do one request. */
export const REQUEST_TIMEOUT_MS = 30_000;
/** A ping is answered at once by an extension that is there. */
export const PING_TIMEOUT_MS = 3_000;

/**
 * The ids the extension may have, in the order they are tried: the build's override if set, then the store's,
 * then the development one. Whichever is installed answers.
 */
export function extensionIds(override?: string): string[] {
  return [
    ...new Set(
      [override?.trim(), STORE_EXTENSION_ID, DEV_EXTENSION_ID].filter((id): id is string => !!id),
    ),
  ];
}
