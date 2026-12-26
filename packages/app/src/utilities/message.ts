import i18n from "@/i18n";
import type { TextKey, Translate } from "@/i18n/models";

/**
 * Something to say, kept untranslated so that it follows a change of language: a text key, a key with its
 * values, or a text written elsewhere (the server's), which is translated when it is a known one.
 */
export type Message = string | { key: TextKey; values?: Record<string, string | number> };

/** The server writes in English; these are the messages it is known to send. */
const SERVER_MESSAGES: Record<string, TextKey> = {
  "Bad Request": "errors:server.badRequest",
  "The documents about you can have at most 8000 characters in total":
    "errors:server.memoryAboutYouFull",
  "This memory exists already": "errors:server.memoryExists",
  "Passwords, keys, tokens and card numbers are not saved": "errors:server.memorySecret",
  "The memory is full": "errors:server.memoryFull",
  "A memory with this title exists already": "errors:server.memoryTitle",
  "Validate failed": "errors:server.validation",
  Conflict: "errors:server.conflict",
  "Email already exists": "errors:server.emailExists",
  "Username already exists": "errors:server.usernameExists",
  "Resource Not Found": "errors:notFound",
  "User not found": "errors:server.userNotFound",
  "Role not found": "errors:server.roleNotFound",
  "Unauthorized or Access Token is expired.": "errors:signedOut",
  "The email or password you entered is invalid.": "errors:server.badCredentials",
  "Invalid or expired refresh token": "errors:signedOut",
  "Access token has expired": "errors:signedOut",
  "Access denied.": "errors:forbidden",
  "Account is disabled": "errors:server.accountDisabled",
  "Method Not Allowed": "errors:other",
  "Unsupported Media Type": "errors:server.unsupportedMedia",
  "Internal Server Error": "errors:server.internal",
  "External service error": "errors:server.externalService",
  "Service unavailable": "errors:server.unavailable",
  "A reply is already being written": "errors:replyInProgress",
  "Too many replies are running": "errors:server.tooManyReplies",
  "The reply is no longer running": "errors:server.replyNotRunning",
  "The models are not available right now": "errors:server.modelsUnavailable",
  "The attachment is already sent with a message": "errors:server.attachmentSent",
  "file: must be a PDF": "errors:file.notPdf",
  "sourceLanguage: unsupported language": "errors:server.sourceLanguage",
  "targetLanguage: unsupported language": "errors:server.targetLanguage",
  "title: must not be blank": "errors:server.titleBlank",
  "title: is required": "errors:server.titleBlank",
  "This account is deactivated": "errors:server.accountDeactivated",
  "This session is not an admin's": "errors:server.notAdminSession",
  "You are already signed in as this user": "errors:server.alreadyThisUser",
  "You cannot change your own account here": "errors:server.ownAccount",
  "You cannot sign in as another admin": "errors:server.otherAdmin",
  "Google login is not configured": "errors:server.googleNotConfigured",
  "Google sign-in failed": "errors:server.googleFailed",
  "Google sign-in is unavailable. Try again.": "errors:server.googleUnavailable",
};

export function messageText(message: Message | Message[], t: Translate): string {
  if (Array.isArray(message)) return message.map((one) => messageText(one, t)).join(" ");
  if (typeof message !== "string") return String(t(message.key, message.values as never));
  const key = SERVER_MESSAGES[message] ?? (i18n.exists(message) ? (message as TextKey) : undefined);
  return key ? String(t(key)) : message;
}
