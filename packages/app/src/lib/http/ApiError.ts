export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly httpStatus: number;
  /** Envelope status code, such as "401001". */
  readonly code: string;
  /** What the envelope carried besides the message, if anything. */
  readonly data: unknown;

  constructor(httpStatus: number, code: string, message: string, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.httpStatus = httpStatus;
    this.code = code;
    this.data = data;
  }
}
