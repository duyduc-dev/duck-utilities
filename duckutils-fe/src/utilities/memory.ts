import type { EditResult } from "@/api/memory/models";
import type { Translate } from "@/i18n/models";
import { ApiError } from "@/lib/http";
import { sayError } from "./errorText";
import { limitReached } from "./usageLimit";
import { messageText, type Message } from "./message";

/** The longest instruction or imported text the server takes. */
export const MAX_EDIT_LENGTH = 20_000;

/** Server messages that give no reason. */
// i18n-ignore
const GENERIC = new Set(["errors:other", "Bad Request", "Validate failed", "Conflict"]);

/** A failed memory request, as something to show. */
export function memoryError(error: unknown): Message {
  if (error instanceof ApiError) {
    const { httpStatus, message } = error;
    // a refusal of the memory says why: a full store, the cap, a title taken, a secret
    if ((httpStatus === 400 || httpStatus === 409) && !GENERIC.has(message)) return message;
    if (httpStatus === 404) return "settings:memory.gone";
  }
  const limit = limitReached(error);
  if (limit) return `chat:limit.${limit.scope}`;
  return sayError(error);
}

/** What an edit by instruction did, in one line. */
export function editSummary(changes: EditResult["changes"], t: Translate) {
  if (changes.length === 0) return t("settings:memory.noChanges");
  return changes
    .map(({ action, title, reason }) =>
      action === "rejected"
        ? t("chat:memory.rejected", {
            reason: messageText(reason ?? "errors:other", t),
          })
        : t(`settings:memory.changed.${action}`, { title: title ?? "" }),
    )
    .join(" · ");
}
