import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './client'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Une erreur métier (4xx) ne se corrige pas en réessayant.
      retry: (tentatives, erreur) =>
        !(erreur instanceof ApiError && erreur.status >= 400 && erreur.status < 500) && tentatives < 2,
    },
    mutations: { retry: false },
  },
})
