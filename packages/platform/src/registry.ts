import type { Platform } from "./models";

let current: Platform | null = null;

/** Called once, before anything of the app runs. */
export function setPlatform(platform: Platform): void {
  current = platform;
}

/** For code outside React (the HTTP client, the stores); components use `usePlatform`. */
export function getPlatform(): Platform {
  if (!current) throw new Error("No platform: setPlatform must run before the app starts");
  return current;
}
