import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AuthContext, type AuthValeur, type Role } from '../auth/AuthContext'
import { ToastProvider } from '../components/Toast'

type Options = { role?: Role; route?: string; chemin?: string; id?: number }

/** Rend un écran avec ses fournisseurs (react-query neuf, utilisateur connecté, notifications, routeur). */
export function rendre(ui: ReactElement, { role = 'PHARMACIEN', route = '/', chemin = '*', id = 1 }: Options = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const auth: AuthValeur = {
    me: {
      id,
      username: 'test',
      nomComplet: 'Test',
      role,
      emplacementId: role === 'SATELLITE' ? 5 : null,
      emplacementNom: role === 'SATELLITE' ? 'Chirurgie – Bloc 1' : null,
    },
    chargement: false,
    connecter: async () => {},
    deconnecter: async () => {},
    aRole: (...roles) => roles.includes(role),
  }
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <ToastProvider>
          <MemoryRouter initialEntries={[route]}>
            <Routes>
              <Route path={chemin} element={ui} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

/** Appels reçus par le faux fetch pour une méthode et un chemin. */
export function appels(fetchMock: { mock: { calls: unknown[][] } }, methode: string, chemin: string) {
  return fetchMock.mock.calls.filter(([url, init]) => {
    const u = new URL(String(url), 'http://localhost')
    return u.pathname === chemin && ((init as RequestInit | undefined)?.method ?? 'GET').toUpperCase() === methode
  })
}
