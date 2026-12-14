import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { ProduitDto } from '../produits/api'
import type { StockLotDto } from './api'
import StockProduitPage from './StockProduitPage'

const PRODUIT: ProduitDto = {
  id: 1,
  code: 'P00001',
  nom: 'Céfazoline',
  categorieId: 1,
  categorieNom: 'Médicaments',
  formeDosage: null,
  uniteBase: 'flacon',
  unitesParBoite: 25,
  seuilMin: 100,
  prixAchat: 185,
  prixUsage: 230,
  actif: true,
  codesFabricant: [],
}

const ligne = (x: Partial<StockLotDto>): StockLotDto => ({
  lotId: 4,
  numeroLot: 'L24',
  datePeremption: '2031-01-31',
  emplacementId: 1,
  emplacementNom: 'Pharmacie centrale',
  emplacementType: 'CENTRAL',
  quantite: 50,
  prixAchatUnitaire: 185,
  bloque: false,
  motifBlocage: null,
  ...x,
})

const routes = (lots: StockLotDto[], extra: Record<string, () => Response> = {}) => ({
  'GET /api/produits/1': () => json(200, PRODUIT),
  'GET /api/stock/produits/1': () => json(200, lots),
  'GET /api/mouvements': () => json(200, { content: [], total: 0, page: 0, size: 10 }),
  ...extra,
})

const ouvrir = (role: 'PHARMACIEN' | 'CONSULTATION') =>
  rendre(<StockProduitPage />, { role, route: '/stock/1', chemin: '/stock/:id' })

describe('StockProduitPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('bloque un lot en isolant son stock central', async () => {
    const fetchMock = mockFetch(
      routes([ligne({}), ligne({ emplacementId: 5, emplacementNom: 'Bloc 1', emplacementType: 'SATELLITE', quantite: 8 })], {
        'POST /api/lots/4/blocage': () => new Response(null, { status: 204 }),
      }),
    )
    ouvrir('PHARMACIEN')
    const user = userEvent.setup()
    expect(await screen.findAllByRole('button', { name: 'Bloquer le lot L24' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Bloquer le lot L24' }))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByLabelText('Isoler aussi les 50 unités du stock central en quarantaine')).toBeChecked()
    await user.click(within(fenetre).getByRole('button', { name: 'Bloquer le lot' }))
    expect(within(fenetre).getByText('Indiquez la raison.')).toBeInTheDocument()
    await user.type(within(fenetre).getByLabelText(/Raison/), 'Rappel du fabricant')
    await user.click(within(fenetre).getByRole('button', { name: 'Bloquer le lot' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/lots/4/blocage')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/lots/4/blocage')[0][1] as RequestInit).body))).toEqual({
      motif: 'Rappel du fabricant',
      isolerStockCentral: true,
    })
  })

  it('signale un lot bloqué et propose de le débloquer', async () => {
    const fetchMock = mockFetch(
      routes([ligne({ bloque: true, motifBlocage: 'Rappel du fabricant' })], {
        'POST /api/lots/4/deblocage': () => new Response(null, { status: 204 }),
      }),
    )
    ouvrir('PHARMACIEN')
    expect(await screen.findByText('Rappel du fabricant')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Débloquer le lot L24' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Débloquer' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/lots/4/deblocage')).toHaveLength(1))
  })

  it('la consultation ne peut ni isoler ni bloquer', async () => {
    mockFetch(routes([ligne({})]))
    ouvrir('CONSULTATION')
    expect(await screen.findByText('L24')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Isoler en quarantaine le lot L24' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bloquer le lot L24' })).not.toBeInTheDocument()
  })
})
