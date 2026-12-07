import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api/api-error'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      // 4xx answers will not change on retry; the API client already handles 401 by refreshing.
      retry: (failureCount, error) => {
        const rejected =
          error instanceof ApiError && error.httpStatus >= 400 && error.httpStatus < 500
        return !rejected && failureCount < 2
      },
    },
    // Run while offline too, so logout always clears and forms report the failure.
    mutations: { networkMode: 'always' },
  },
})
