import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import ReceptionDetailPage from './ReceptionDetailPage'

const ligne = (id: number, nom: string, horsBon: boolean) => ({
  id,
  produitId: id,
  produitCode: `P0000${id}`,
  produitNom: nom,
  lotId: id * 10,
  numeroLot: `L${id}`,
  datePeremption: '2028-06-30',
  quantiteUnites: 100,
  nombreBoites: 1,
  prixAchatUnitaire: 12,
  codeSource: 'GS1_AVEC_LOT',
  etiquettesRequises: false,
  horsBon,
})

describe('ReceptionDetailPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renvoie au bon de demande et marque les produits hors bon', async () => {
    mockFetch({
      'GET /api/receptions/7': () =>
        json(200, {
          id: 7,
          numero: 'REC-2026-00007',
          dateReception: '2026-12-08',
          fournisseurId: 4,
          fournisseurNom: 'MediPlus',
          numeroBl: null,
          bonDemandeId: 9,
          bonDemandeNumero: 'BC-046-2026',
          utilisateur: 'Test',
          lignes: [ligne(1, 'Compresse', false), ligne(2, 'Bétadine', true)],
        }),
    })
    rendre(<ReceptionDetailPage />, { route: '/receptions/7', chemin: '/receptions/:id' })

    expect(await screen.findByRole('link', { name: 'BC-046-2026' })).toHaveAttribute('href', '/achats/9')
    const betadine = screen.getByRole('link', { name: 'Bétadine' }).closest('tr') as HTMLElement
    expect(within(betadine).getByText('Hors bon')).toBeInTheDocument()
    const compresse = screen.getByRole('link', { name: 'Compresse' }).closest('tr') as HTMLElement
    expect(within(compresse).queryByText('Hors bon')).not.toBeInTheDocument()
  })
})
