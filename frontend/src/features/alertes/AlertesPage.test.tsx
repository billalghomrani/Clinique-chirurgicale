import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { AlerteDto } from './api'
import AlertesPage from './AlertesPage'

const alerte = (x: Partial<AlerteDto>): AlerteDto => ({
  type: 'RUPTURE',
  gravite: 'CRITIQUE',
  emplacementId: 5,
  emplacement: 'Chirurgie – Bloc 1',
  produitId: 8,
  produitCode: 'P-008',
  produitNom: 'Sérum physiologique',
  uniteBase: 'flacon',
  lotId: null,
  lotNumero: null,
  datePeremption: null,
  quantite: 0,
  seuil: 20,
  quantiteSuggeree: 60,
  jours: null,
  documentType: null,
  documentId: null,
  reference: null,
  date: null,
  ...x,
})

const reponse = (alertes: AlerteDto[]) =>
  json(200, { compteurs: { RUPTURE: 1, PEREMPTION_PROCHE: 1, TRANSFERT_NON_RECEPTIONNE: 1 }, total: 3, critiques: 1, alertes })

describe('AlertesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('liste les alertes avec un lien pour agir et filtre par type', async () => {
    const fetchMock = mockFetch({
      'GET /api/alertes': (_, url) =>
        url.searchParams.get('type') === 'PEREMPTION_PROCHE'
          ? reponse([alerte({ type: 'PEREMPTION_PROCHE', gravite: 'ATTENTION', lotId: 4, lotNumero: 'L-44', datePeremption: '2027-01-15', jours: 38, quantite: 12 })])
          : reponse([
              alerte({}),
              alerte({ type: 'TRANSFERT_NON_RECEPTIONNE', gravite: 'ATTENTION', produitId: null, produitNom: null, produitCode: null, documentType: 'DEMANDE', documentId: 3, reference: 'DEM-2026-00003', jours: 4 }),
            ]),
      'GET /api/emplacements': () => json(200, []),
    })
    rendre(<AlertesPage />, { route: '/alertes' })
    expect(await screen.findByRole('link', { name: 'Sérum physiologique' })).toHaveAttribute('href', '/stock/produits/8')
    expect(screen.getByText('0 flacon pour un seuil de 20')).toBeInTheDocument()
    expect(screen.getByText('Quantité suggérée : 60 flacon')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'DEM-2026-00003' })).toHaveAttribute('href', '/demandes-pharmacies/3')
    expect(screen.getByText('Expédié il y a 4 jours')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Toutes (3)' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.setup().click(screen.getByRole('button', { name: 'Péremption proche (1)' }))
    expect(await screen.findByText('dans 38 jours', { exact: false })).toBeInTheDocument()
    await waitFor(() =>
      expect(appels(fetchMock, 'GET', '/api/alertes').some(([u]) => String(u).includes('type=PEREMPTION_PROCHE'))).toBe(true),
    )
  })

  it('la pharmacie satellite va réceptionner le transfert en retard', async () => {
    const fetchMock = mockFetch({
      'GET /api/alertes': () =>
        reponse([alerte({ type: 'TRANSFERT_NON_RECEPTIONNE', gravite: 'ATTENTION', produitId: null, produitNom: null, documentType: 'DEMANDE', documentId: 3, reference: 'DEM-2026-00003', jours: 3 })]),
    })
    rendre(<AlertesPage />, { role: 'SATELLITE', route: '/alertes?type=TRANSFERT_NON_RECEPTIONNE' })
    expect(await screen.findByRole('link', { name: 'DEM-2026-00003' })).toHaveAttribute('href', '/a-receptionner/3')
    expect(screen.queryByRole('button', { name: /Nouvelle demande/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Pharmacie')).not.toBeInTheDocument()
    expect(appels(fetchMock, 'GET', '/api/emplacements')).toHaveLength(0)
  })
})
