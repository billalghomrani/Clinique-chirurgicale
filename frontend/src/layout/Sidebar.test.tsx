import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthValeur, type Role } from '../auth/AuthContext'
import { json, mockFetch } from '../test/fetchMock'
import Sidebar from './Sidebar'

function afficher(role: Role, route = '/stock', reduit?: boolean, onBasculer?: () => void) {
  const valeur: AuthValeur = {
    me: {
      id: 1,
      username: 'u',
      nomComplet: 'U',
      role,
      emplacementId: role === 'SATELLITE' ? 5 : null,
      emplacementNom: role === 'SATELLITE' ? 'Chirurgie – Bloc 1' : null,
    },
    chargement: false,
    connecter: async () => {},
    deconnecter: async () => {},
    aRole: (...roles) => roles.includes(role),
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={valeur}>
        <MemoryRouter initialEntries={[route]}>
          <Sidebar reduit={reduit} onBasculer={onBasculer} />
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

  it('montre le menu de la pharmacie satellite', () => {
    afficher('SATELLITE', '/ma-pharmacie')
    expect(screen.getByRole('link', { name: 'Ma pharmacie' })).toHaveAttribute('href', '/ma-pharmacie')
    expect(screen.getByRole('link', { name: 'Demandes' })).toHaveAttribute('href', '/demandes')
    expect(screen.getByRole('link', { name: 'À réceptionner' })).toHaveAttribute('href', '/a-receptionner')
    expect(screen.getByRole('link', { name: 'Mouvements' })).toHaveAttribute('href', '/ma-pharmacie/mouvements')
    expect(screen.queryByRole('link', { name: 'Stock' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Réceptions' })).not.toBeInTheDocument()
    expect(screen.queryByText('Paramètres')).not.toBeInTheDocument()
  })

  it("ne marque que « Ma pharmacie » sur sa page, et que « Mouvements » sur la sienne", () => {
    afficher('SATELLITE', '/ma-pharmacie/mouvements')
    expect(screen.getByRole('link', { name: 'Mouvements' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Ma pharmacie' })).not.toHaveAttribute('aria-current')
  })

  it('compte les envois à réceptionner', async () => {
    mockFetch({
      'GET /api/etablissement': () => json(200, { nomCourt: 'Rose des Sables', logoVersion: 3 }),
      'GET /api/demandes/compteurs': () => json(200, { aTraiter: 0, aReceptionner: 2, ecarts: 0, retours: 0, inventaires: 0 }),
    })
    afficher('SATELLITE', '/ma-pharmacie')
    const lien = await screen.findByRole('link', { name: 'À réceptionner 2 en attente' })
    expect(within(lien).getByText('2')).toHaveClass('sidebar-badge')
  })

  it('compte les demandes et les écarts à traiter, sans pastille à zéro', async () => {
    mockFetch({
      'GET /api/etablissement': () => json(200, { nomCourt: 'Rose des Sables', logoVersion: 3 }),
      'GET /api/demandes/compteurs': () => json(200, { aTraiter: 3, aReceptionner: 0, ecarts: 1, retours: 0, inventaires: 0 }),
    })
    afficher('PHARMACIEN')
    const demandes = await screen.findByRole('link', { name: 'Demandes des pharmacies 3 en attente' })
    expect(within(demandes).getByText('3')).toHaveClass('sidebar-badge')
    const ecarts = screen.getByRole('link', { name: 'Écarts 1 en attente' })
    expect(within(ecarts).getByText('1')).toHaveClass('sidebar-badge')
    expect(document.querySelectorAll('.sidebar-badge')).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'À réceptionner' })).not.toBeInTheDocument()
  })

  it('se replie en gardant le nom de chaque lien pour les lecteurs d’écran et en infobulle', async () => {
    const basculer = vi.fn()
    afficher('PHARMACIEN', '/stock', true, basculer)
    const lien = screen.getByRole('link', { name: 'Stock' })
    expect(lien).toHaveAttribute('title', 'Stock')
    const bouton = screen.getByRole('button', { name: 'Déplier le menu' })
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    bouton.click()
    expect(basculer).toHaveBeenCalledOnce()
    expect(document.querySelector('.sidebar')).toHaveClass('sidebar--reduite')
  })
})
