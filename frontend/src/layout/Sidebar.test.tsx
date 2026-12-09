import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthValeur, type Role } from '../auth/AuthContext'
import { json, mockFetch } from '../test/fetchMock'
import Sidebar from './Sidebar'

function afficher(role: Role) {
  const valeur: AuthValeur = {
    me: { id: 1, username: 'u', nomComplet: 'U', role },
    chargement: false,
    connecter: async () => {},
    deconnecter: async () => {},
    aRole: (...roles) => roles.includes(role),
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={valeur}>
        <MemoryRouter initialEntries={['/stock']}>
          <Sidebar />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

describe('Sidebar', () => {
  beforeEach(() => {
    mockFetch({ 'GET /api/etablissement': () => json(200, { nomCourt: 'Rose des Sables', logoVersion: 3 }) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it("affiche le logo et le nom court de l'établissement", async () => {
    afficher('PHARMACIEN')
    expect(screen.getByText('Pharmacie Centrale')).toBeInTheDocument()
    expect(await screen.findByText('Rose des Sables')).toBeInTheDocument()
    const logo = document.querySelector('.sidebar-logo img')
    expect(logo?.getAttribute('src')).toContain('/api/etablissement/logo?v=3')
  })

  it("place l'établissement en tête des paramètres", () => {
    afficher('ADMIN')
    expect(screen.getByRole('link', { name: 'Établissement' })).toHaveAttribute('href', '/parametres/etablissement')
  })

  it('cache les paramètres au préparateur', () => {
    afficher('PREPARATEUR')
    expect(screen.getByRole('link', { name: 'Stock' })).toBeInTheDocument()
    expect(screen.queryByText('Paramètres')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Utilisateurs' })).not.toBeInTheDocument()
  })

  it("montre les paramètres à l'administrateur", () => {
    afficher('ADMIN')
    expect(screen.getByText('Paramètres')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Services et blocs' })).toHaveAttribute('href', '/parametres/services')
  })

  it('marque la page ouverte', () => {
    afficher('PHARMACIEN')
    expect(screen.getByRole('link', { name: 'Stock' })).toHaveAttribute('aria-current', 'page')
  })
})
