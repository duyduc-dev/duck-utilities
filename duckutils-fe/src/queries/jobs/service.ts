import { useQueryClient } from "@tanstack/react-query";
import type { JobApi } from "@/api/jobs/models";
import type { Job } from "@/api/jobs/models";

export const listKey = <T extends Job>(api: JobApi<T>) => [api.key, "list"];
export const itemKey = <T extends Job>(api: JobApi<T>, id: string) => [api.key, "item", id];

/** Puts a mutation's answer in the cache, dropping any older poll still in flight. */
export function useStoreJob<T extends Job>(api: JobApi<T>) {
  const queryClient = useQueryClient();
  return async (job: T) => {
    const key = itemKey(api, String(job.id));
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData(key, job);
    void queryClient.invalidateQueries({ queryKey: listKey(api) });
  };
}
