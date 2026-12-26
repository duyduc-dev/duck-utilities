import { HttpNetworkError, type HttpRequest, type HttpResponse } from "@duckutils/platform/models";
import { getPlatform } from "@duckutils/platform/registry";
import { ApiError } from "./ApiError";

interface Envelope<T> {
  status: string;
  message: string;
  data?: T;
}

/** What a caller says about a call: everything of an `HttpRequest` but the path, which is its own argument. */
export type ApiRequest = Omit<HttpRequest, "url">;

/** Where the API lives, for what builds a link to it. */
export const apiUrl = (): string => getPlatform().apiUrl;

export const isOk = ({ status }: HttpResponse): boolean => status >= 200 && status < 300;

export async function toApiError({ status, data }: HttpResponse): Promise<ApiError> {
  let body = data;
  // A failed file download still carries the JSON envelope, wrapped in a Blob.
  if (body instanceof Blob)
    body = await body
      .text()
      .then(JSON.parse)
      .catch(() => null);
  const envelope = body as Partial<Envelope<never>> | null | undefined;
  return new ApiError(
    status,
    envelope?.status ?? "",
    envelope?.message ?? "errors:other",
    envelope?.data,
  );
}

export const unwrap = <T>(body: unknown) => (body as Envelope<T> | null | undefined)?.data as T;

/** Sends the call through the platform; one that got no answer is a server that cannot be reached. */
export async function send(request: HttpRequest): Promise<HttpResponse> {
  const { http } = getPlatform();
  try {
    return request.data instanceof FormData
      ? await http.upload({ ...request, data: request.data })
      : await http.request(request);
  } catch (error) {
    if (error instanceof HttpNetworkError) throw new ApiError(0, "", "errors:unreachable");
    throw error;
  }
}

/** A call without a session (login, register, refresh, logout) that unwraps the envelope. */
export const request = async <T>(url: string, config?: ApiRequest): Promise<T> => {
  const response = await send({ ...config, url });
  if (!isOk(response)) throw await toApiError(response);
  return unwrap<T>(response.data);
};
