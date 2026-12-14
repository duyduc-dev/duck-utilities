import { API_URL } from "@/lib/http";
import type { Message } from "@/utilities/message";

/** The kinds of picture that can be chosen. */
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const MAX_AVATAR_BYTES = 10 * 1024 * 1024;

/**
 * Where an `avatarUrl` is: an address of its own (Google), or a path on the API's host, which is not
 * this page's.
 */
export function avatarSrc(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (!url.startsWith("/")) return url;
  return new URL(url, new URL(API_URL, window.location.origin)).href;
}

/** Why a file cannot be a photo, or an empty string if it can. */
export function avatarProblem(file: File): Message {
  if (!AVATAR_TYPES.includes(file.type) || file.size === 0) return "settings:avatar.notImage";
  if (file.size > MAX_AVATAR_BYTES) return "settings:avatar.tooLarge";
  return "";
}
