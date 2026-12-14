import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { InventaireResumeDto } from './api'
import InventairesPage from './InventairesPage'

const resume = (x: Partial<InventaireResumeDto>): InventaireResumeDto => ({
  id: 9,
  numero: 'INV-2026-00009',
  emplacementId: 5,
  emplacement: 'Chirurgie – Bloc 1',
  statut: 'SOUMIS',
  categorie: null,
  aveugle: false,
  creeLe: '2026-12-08T09:00:00+01:00',
  creePar: 'bloc1',
  lignes: 12,
  comptees: 12,
  ecarts: 2,
  valeurEcart: -40,
  valideLe: null,
  motifRenvoi: null,
  ...x,
})

describe('InventairesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('la centrale voit les inventaires de toutes les pharmacies', async () => {
    mockFetch({
      'GET /api/inventaires': () => json(200, { content: [resume({}), resume({ id: 10, numero: 'INV-2026-00010', emplacement: 'Pharmacie centrale', statut: 'EN_COURS', comptees: 3, ecarts: null, valeurEcart: null, aveugle: true })], total: 2, page: 0, size: 20 }),
      'GET /api/emplacements': () => json(200, []),
    })
    rendre(<InventairesPage />, { role: 'PHARMACIEN', route: '/inventaires' })
    expect(await screen.findByText('INV-2026-00009')).toBeInTheDocument()
    expect(screen.getByText('INV-2026-00010')).toBeInTheDocument()
    expect(screen.getByLabelText('3 lots comptés sur 12')).toBeInTheDocument()
  })

  it("un satellite ouvre un inventaire d'une catégorie à l'aveugle", async () => {
    const fetchMock = mockFetch({
      'GET /api/inventaires': () => json(200, { content: [], total: 0, page: 0, size: 20 }),
      'GET /api/categories': () => json(200, [{ id: 4, nom: 'Consommable', actif: true }]),
      'POST /api/inventaires': () =>
        json(201, { id: 11, numero: 'INV-2026-00011', resume: { lignes: 7, comptees: 0 }, lignes: [] }),
    })
    rendre(<InventairesPage />, { role: 'SATELLITE', route: '/inventaires' })
    expect(appels(fetchMock, 'GET', '/api/emplacements')).toHaveLength(0)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Nouvel inventaire' }))
    await user.selectOptions(screen.getByLabelText(/Périmètre/), await screen.findByRole('option', { name: 'Consommable' }))
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: "Ouvrir l'inventaire" }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/inventaires')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/inventaires')[0][1] as RequestInit).body))).toEqual({ categorieId: 4, aveugle: true, note: null })
  })
})
