import { useMutation } from "@tanstack/react-query";
import type { JobApi } from "@/api/jobs/models";
import type { Job } from "@/api/jobs/models";

export const useDownloadJob = <T extends Job>(api: JobApi<T>) =>
  useMutation({ mutationFn: api.download });
