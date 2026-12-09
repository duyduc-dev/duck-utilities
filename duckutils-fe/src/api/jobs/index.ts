import { apiDownload, apiFetch } from "@/lib/http";
import type { Job } from "@/api/jobs/models";
import { saveBlob } from "@/utilities/jobs";

interface JobApiOptions<T extends Job> {
  /** First part of the query keys. */
  key: string;
  /** API path of the collection. */
  root: string;
  /** Used when the download response has no readable file name. */
  fallbackName: (job: T) => string;
}

/** The endpoints every file tool has: list, get, create, cancel, retry, download. */
export function createJobApi<T extends Job>({ key, root, fallbackName }: JobApiOptions<T>) {
  const itemPath = (id: string) => `${root}/${encodeURIComponent(id)}`;

  return {
    key,
    list: () => apiFetch<T[]>(root),
    get: (id: string) => apiFetch<T>(itemPath(id)),
    create: (fields: Record<string, string | Blob>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return apiFetch<T>(root, { method: "POST", data: body });
    },
    cancel: (id: string) => apiFetch<T>(`${itemPath(id)}/cancel`, { method: "POST" }),
    retry: (id: string) => apiFetch<T>(`${itemPath(id)}/retry`, { method: "POST" }),
    download: async (job: T) => {
      const { blob, fileName } = await apiDownload(`${itemPath(job.id)}/download`);
      saveBlob(blob, fileName ?? fallbackName(job));
    },
  };
}

export type JobApi<T extends Job> = ReturnType<typeof createJobApi<T>>;
