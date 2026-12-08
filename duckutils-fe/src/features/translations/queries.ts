import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  cancelTranslation,
  createTranslation,
  downloadTranslation,
  fetchTranslation,
  fetchTranslations,
  retryTranslation,
} from './api'
import { POLL_INTERVAL_MS } from './constants'
import type { Translation } from './models'
import { isActive } from './service'

const keys = {
  list: ['translations', 'list'] as const,
  item: (id: string) => ['translations', 'item', id] as const,
}

export const useTranslations = () =>
  useQuery({
    queryKey: keys.list,
    queryFn: fetchTranslations,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? POLL_INTERVAL_MS : false),
  })

export const useTranslation = (id: string) =>
  useQuery({
    queryKey: keys.item(id),
    queryFn: () => fetchTranslation(id),
    refetchInterval: (query) =>
      query.state.data && isActive(query.state.data) ? POLL_INTERVAL_MS : false,
  })

/** Puts a mutation's answer in the cache, dropping any older poll still in flight. */
function useStoreTranslation() {
  const queryClient = useQueryClient()
  return async (translation: Translation) => {
    const key = keys.item(String(translation.id))
    await queryClient.cancelQueries({ queryKey: key })
    queryClient.setQueryData(key, translation)
    void queryClient.invalidateQueries({ queryKey: keys.list })
  }
}

export function useCreateTranslation() {
  const onSuccess = useStoreTranslation()
  return useMutation({ mutationFn: createTranslation, onSuccess })
}

export function useCancelTranslation() {
  const onSuccess = useStoreTranslation()
  return useMutation({ mutationFn: cancelTranslation, onSuccess })
}

export function useRetryTranslation() {
  const onSuccess = useStoreTranslation()
  return useMutation({ mutationFn: retryTranslation, onSuccess })
}

export const useDownloadTranslation = () => useMutation({ mutationFn: downloadTranslation })
