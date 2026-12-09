export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly httpStatus: number;
  /** Envelope status code, such as "401001". */
  readonly code: string;

  constructor(httpStatus: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.httpStatus = httpStatus;
    this.code = code;
  }
}
