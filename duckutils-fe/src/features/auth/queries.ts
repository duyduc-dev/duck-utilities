import { queryOptions, useMutation, useQuery } from '@tanstack/react-query'
import { fetchCurrentUser, login, logout, register } from './auth-api'

export const currentUserQuery = queryOptions({
  queryKey: ['auth', 'me'],
  queryFn: fetchCurrentUser,
})

export const useCurrentUser = () => useQuery(currentUserQuery)

// gcTime 0: do not keep submitted passwords in the mutation cache.
export const useLogin = () => useMutation({ mutationFn: login, gcTime: 0 })

export const useRegister = () => useMutation({ mutationFn: register, gcTime: 0 })

export const useLogout = () => useMutation({ mutationFn: logout })
