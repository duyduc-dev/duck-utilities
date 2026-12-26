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
