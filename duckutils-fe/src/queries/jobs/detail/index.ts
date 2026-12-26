import { useQuery } from "@tanstack/react-query";
import type { JobApi } from "@/api/jobs/models";
import type { Job } from "@/api/jobs/models";
import { isActive, POLL_INTERVAL_MS } from "@/utilities/jobs";
import { itemKey } from "../service";

export const useJob = <T extends Job>(api: JobApi<T>, id: string) =>
  useQuery({
    queryKey: itemKey(api, id),
    queryFn: () => api.get(id),
    refetchInterval: (query) =>
      query.state.data && isActive(query.state.data) ? POLL_INTERVAL_MS : false,
  });
