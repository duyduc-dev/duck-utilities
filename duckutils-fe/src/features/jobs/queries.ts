import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JobApi } from './api'
import { POLL_INTERVAL_MS } from './constants'
import type { Job } from './models'
import { isActive } from './service'

const listKey = <T extends Job>(api: JobApi<T>) => [api.key, 'list']
const itemKey = <T extends Job>(api: JobApi<T>, id: string) => [api.key, 'item', id]

export const useJobs = <T extends Job>(api: JobApi<T>) =>
  useQuery({
    queryKey: listKey(api),
    queryFn: api.list,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? POLL_INTERVAL_MS : false),
  })

export const useJob = <T extends Job>(api: JobApi<T>, id: string) =>
  useQuery({
    queryKey: itemKey(api, id),
    queryFn: () => api.get(id),
    refetchInterval: (query) =>
      query.state.data && isActive(query.state.data) ? POLL_INTERVAL_MS : false,
  })

/** Puts a mutation's answer in the cache, dropping any older poll still in flight. */
function useStoreJob<T extends Job>(api: JobApi<T>) {
  const queryClient = useQueryClient()
  return async (job: T) => {
    const key = itemKey(api, String(job.id))
    await queryClient.cancelQueries({ queryKey: key })
    queryClient.setQueryData(key, job)
    void queryClient.invalidateQueries({ queryKey: listKey(api) })
  }
}

export function useCreateJob<T extends Job>(api: JobApi<T>) {
  const onSuccess = useStoreJob(api)
  return useMutation({ mutationFn: api.create, onSuccess })
}

export function useCancelJob<T extends Job>(api: JobApi<T>) {
  const onSuccess = useStoreJob(api)
  return useMutation({ mutationFn: api.cancel, onSuccess })
}

export function useRetryJob<T extends Job>(api: JobApi<T>) {
  const onSuccess = useStoreJob(api)
  return useMutation({ mutationFn: api.retry, onSuccess })
}

export const useDownloadJob = <T extends Job>(api: JobApi<T>) =>
  useMutation({ mutationFn: api.download })
