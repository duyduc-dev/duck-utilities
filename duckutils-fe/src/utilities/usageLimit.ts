import type { LimitReached } from "@/api/usage/models";
import { ApiError } from "@/lib/http";

/** The refusal of a message for a used-up limit; null for any other failure. */
export function limitReached(error: unknown): LimitReached | null {
  if (!(error instanceof ApiError) || error.httpStatus !== 429) return null;
  // told apart from the other 429s by what it carries
  const data = error.data as Partial<LimitReached> | undefined;
  if (data?.scope !== "session" && data?.scope !== "week") return null;
  return { scope: data.scope, resetsAt: data.resetsAt ?? null };
}

/** A moment as the user reads it: the time alone when it is today. */
export function formatMoment(iso: string, language: string) {
  const date = new Date(iso);
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(language, {
    ...(today ? {} : { weekday: "short", day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
  });
}
