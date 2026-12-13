import { ApiError } from "@/lib/http";

/*
 * What a failure is called on screen. A server's or the browser's own message is never shown: it can be
 * technical, or missing.
 */

export const SIGNED_OUT = "Your sign-in expired. Sign in again to continue.";
const OFFLINE = "The connection was lost. Check your network and try again.";
export const RECONNECTING = "The connection was lost. Reconnecting…";
const BUSY = "The assistant is busy right now. Try again in a moment.";
export const UNFINISHED = "The reply could not be finished. Press Retry to write it again.";
const OTHER = "Something went wrong. Try again.";

/** An error whose message was written for the user, and is shown as it is. */
export class UserError extends Error {}

export function sayError(error: unknown) {
  if (error instanceof UserError) return error.message;
  // what fetch throws when it cannot connect or the connection drops
  if (error instanceof TypeError) return OFFLINE;
  if (!(error instanceof ApiError)) return OTHER;

  const { httpStatus } = error;
  if (httpStatus === 0) return OFFLINE;
  if (httpStatus === 401) return SIGNED_OUT;
  if (httpStatus === 403) return "You do not have access to this.";
  if (httpStatus === 404) return "This could not be found. It may have been deleted.";
  if (httpStatus === 409) return "A reply is still being written. Wait for it to finish.";
  if (httpStatus === 413) return "That is too large to send.";
  if (httpStatus === 429 || httpStatus >= 500) return BUSY;
  return OTHER;
}

/** The server refused the request as it is: it did nothing, and sending it again will not help. */
export const isRefusal = (error: unknown) =>
  error instanceof ApiError && error.httpStatus >= 400 && error.httpStatus < 500;
