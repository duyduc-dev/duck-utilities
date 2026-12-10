import axios, { type AxiosError, type AxiosRequestConfig } from "axios";
import { ApiError } from "./ApiError";

interface Envelope<T> {
  status: string;
  message: string;
  data?: T;
}

export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:8080/api";

export const createHttp = () => axios.create({ baseURL: API_URL });

export async function toApiError({ response }: AxiosError): Promise<ApiError> {
  if (!response) return new ApiError(0, "", "Cannot reach the server. Try again.");
  let body = response.data;
  // A failed file download still carries the JSON envelope, wrapped in a Blob.
  if (body instanceof Blob)
    body = await body
      .text()
      .then(JSON.parse)
      .catch(() => null);
  const envelope = body as Partial<Envelope<never>> | null | undefined;
  return new ApiError(
    response.status,
    envelope?.status ?? "",
    envelope?.message ?? "Something went wrong. Try again.",
  );
}

export const unwrap = <T>(body: unknown) => (body as Envelope<T> | null | undefined)?.data as T;

const http = createHttp();
http.interceptors.response.use(undefined, async (failure: AxiosError) => {
  throw await toApiError(failure);
});

/** A call without a session (login, register, refresh, logout) that unwraps the envelope. */
export const request = async <T>(url: string, config?: AxiosRequestConfig): Promise<T> =>
  unwrap<T>((await http.request({ ...config, url })).data);
