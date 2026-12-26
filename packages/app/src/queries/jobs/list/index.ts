import { useQuery } from "@tanstack/react-query";
import type { JobApi } from "@/api/jobs/models";
import type { Job } from "@/api/jobs/models";
import { isActive, POLL_INTERVAL_MS } from "@/utilities/jobs";
import { listKey } from "../service";

export const useJobs = <T extends Job>(api: JobApi<T>) =>
  useQuery({
    queryKey: listKey(api),
    queryFn: api.list,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? POLL_INTERVAL_MS : false),
  });
