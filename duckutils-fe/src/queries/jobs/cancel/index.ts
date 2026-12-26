import { useMutation } from "@tanstack/react-query";
import type { JobApi } from "@/api/jobs/models";
import type { Job } from "@/api/jobs/models";
import { useStoreJob } from "../service";

export function useCancelJob<T extends Job>(api: JobApi<T>) {
  const onSuccess = useStoreJob(api);
  return useMutation({ mutationFn: api.cancel, onSuccess });
}
