import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import MaPharmaciePage from './MaPharmaciePage'
import type { LotEmplacementDto } from './api'

const lot = (l: Partial<LotEmplacementDto>): LotEmplacementDto => ({
  produitId: 1,
  produitCode: 'P00001',
  produitNom: 'Céfazoline 1 g',
  uniteBase: 'flacon',
  unitesParBoite: 10,
  lotId: 1,
  numeroLot: 'L1',
  datePeremption: '2028-06-30',
  quantite: 10,
  formeDosage: null,
  bloque: false,
  ...l,
})

const LOTS = [
  lot({ lotId: 1, numeroLot: 'L1', quantite: 20 }),
  lot({ lotId: 2, numeroLot: 'L2', quantite: 5, datePeremption: '2026-12-01' }),
  lot({ produitId: 7, produitCode: 'P00007', produitNom: 'Gants stériles T7,5', uniteBase: 'paire', unitesParBoite: 50, lotId: 3, numeroLot: 'G9', quantite: 100 }),
]

describe('MaPharmaciePage', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T10:00:00') }))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('regroupe les lots sous leur produit, avec le total', async () => {
    mockFetch({ 'GET /api/ma-pharmacie/stock': () => json(200, LOTS) })
    rendre(<MaPharmaciePage />, { role: 'SATELLITE' })

    expect(await screen.findByRole('heading', { name: 'Ma pharmacie' })).toBeInTheDocument()
    expect(screen.getByText('Chirurgie – Bloc 1')).toBeInTheDocument()
    const blocs = await screen.findAllByRole('region')
    expect(blocs).toHaveLength(2)
    const cefazoline = screen.getByRole('region', { name: /Céfazoline 1 g/ })
    expect(within(cefazoline).getByText('P00001')).toBeInTheDocument()
    expect(within(cefazoline).getByText('Total : 2 boîtes + 5 flacons')).toBeInTheDocument()
    expect(within(cefazoline).getByText('L1')).toBeInTheDocument()
    expect(within(cefazoline).getByText('L2')).toBeInTheDocument()
    expect(within(cefazoline).queryByText('G9')).not.toBeInTheDocument()
    const gants = screen.getByRole('region', { name: /Gants stériles/ })
    expect(within(gants).getByText('G9')).toBeInTheDocument()
    expect(within(gants).getByText('Total : 2 boîtes')).toBeInTheDocument()
  })

  it('signale le lot périmé', async () => {
    mockFetch({ 'GET /api/ma-pharmacie/stock': () => json(200, LOTS) })
    rendre(<MaPharmaciePage />, { role: 'SATELLITE' })

    const ligneL2 = (await screen.findByText('L2')).closest('tr')!
    expect(within(ligneL2).getByText('Périmé')).toBeInTheDocument()
    const ligneL1 = screen.getByText('L1').closest('tr')!
    expect(within(ligneL1).queryByText('Périmé')).not.toBeInTheDocument()
  })

  it('filtre par nom, code ou numéro de lot', async () => {
    mockFetch({ 'GET /api/ma-pharmacie/stock': () => json(200, LOTS) })
    rendre(<MaPharmaciePage />, { role: 'SATELLITE' })
    const user = userEvent.setup()
    await screen.findByText('L2')

    await user.type(screen.getByRole('searchbox'), 'L2')
    expect(screen.getAllByRole('region')).toHaveLength(1)
    expect(screen.getByRole('region', { name: /Céfazoline 1 g/ })).toBeInTheDocument()

    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'p00007')
    expect(screen.getAllByRole('region')).toHaveLength(1)
    expect(screen.getByRole('region', { name: /Gants stériles/ })).toBeInTheDocument()
  })

  it('explique que la pharmacie est vide', async () => {
    mockFetch({ 'GET /api/ma-pharmacie/stock': () => json(200, []) })
    rendre(<MaPharmaciePage />, { role: 'SATELLITE' })

    expect(await screen.findByText('Aucun produit en stock')).toBeInTheDocument()
    expect(screen.getByText("Les produits arrivent ici quand vous confirmez la réception d'un envoi.")).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })
})
