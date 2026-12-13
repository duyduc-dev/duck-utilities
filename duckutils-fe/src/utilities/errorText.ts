import { ApiError } from "@/lib/http";

/*
 * What a failure is called on screen, as a text key to show with `messageText`. A server's or the browser's
 * own message is never shown: it can be technical, or missing.
 */

export const SIGNED_OUT = "errors:signedOut";
const OFFLINE = "errors:offline";
export const RECONNECTING = "errors:reconnecting";
const BUSY = "errors:busy";
export const UNFINISHED = "errors:unfinished";
const OTHER = "errors:other";

/** An error whose message was written for the user (a text key), and is shown as it is. */
export class UserError extends Error {}

export function sayError(error: unknown) {
  if (error instanceof UserError) return error.message;
  // what fetch throws when it cannot connect or the connection drops
  if (error instanceof TypeError) return OFFLINE;
  if (!(error instanceof ApiError)) return OTHER;

  const { httpStatus } = error;
  if (httpStatus === 0) return OFFLINE;
  if (httpStatus === 401) return SIGNED_OUT;
  if (httpStatus === 403) return "errors:forbidden";
  if (httpStatus === 404) return "errors:notFound";
  if (httpStatus === 409) return "errors:replyInProgress";
  if (httpStatus === 413) return "errors:tooLarge";
  if (httpStatus === 429 || httpStatus >= 500) return BUSY;
  return OTHER;
}

/** The server refused the request as it is: it did nothing, and sending it again will not help. */
export const isRefusal = (error: unknown) =>
  error instanceof ApiError && error.httpStatus >= 400 && error.httpStatus < 500;
