import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels } from '../../test/rendu'
import { useSuggestion } from './api'

describe('useSuggestion', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('recharge la comparaison à chaque ouverture, sans montrer celle d’avant une modification du bon', async () => {
    const fetchMock = mockFetch({ 'GET /api/bons-demande/9/suggestion': () => json(200, { nombreLignes: 2, fournisseurs: [] }) })
    // Même configuration que l'application : les données restent fraîches 30 s par défaut.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )

    const premiere = renderHook(() => useSuggestion(9), { wrapper })
    await waitFor(() => expect(premiere.result.current.isSuccess).toBe(true))
    premiere.unmount()
    // Le pharmacien retourne au bon, le modifie, puis rouvre le choix du fournisseur.
    await new Promise((fin) => setTimeout(fin, 10))

    const seconde = renderHook(() => useSuggestion(9), { wrapper })
    expect(seconde.result.current.data).toBeUndefined()
    await waitFor(() => expect(seconde.result.current.isSuccess).toBe(true))
    expect(appels(fetchMock, 'GET', '/api/bons-demande/9/suggestion')).toHaveLength(2)
  })
})
