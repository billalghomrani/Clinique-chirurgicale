import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { LotBloqueDto, LotQuarantaineDto } from './api'
import QuarantainePage from './QuarantainePage'

const lot = (x: Partial<LotQuarantaineDto>): LotQuarantaineDto => ({
  lotId: 2,
  produitId: 3,
  produitCode: 'P00003',
  produitNom: 'Seringue 5 ml',
  formeDosage: null,
  uniteBase: 'pièce',
  lotNumero: 'LOIN',
  datePeremption: '2031-01-31',
  perime: false,
  bloque: false,
  quantite: 12,
  valeur: 60,
  depuis: '2026-12-08T10:00:00+01:00',
  motif: 'Emballage abîmé',
  ...x,
})

const BLOQUE: LotBloqueDto = {
  lotId: 9,
  produitId: 5,
  produitCode: 'P00005',
  produitNom: 'Amoxicilline 1 g',
  formeDosage: null,
  uniteBase: 'flacon',
  lotNumero: 'RAPPEL',
  datePeremption: '2030-06-30',
  perime: false,
  motif: 'Rappel du fabricant',
  bloquePar: 'Pharmacien',
  bloqueLe: '2026-12-08T09:00:00+01:00',
  quantiteCentrale: 0,
  quantiteSatellites: 7,
  quantiteTransit: 0,
  quantiteQuarantaine: 30,
}

const routes = (extra: Record<string, () => Response> = {}) => ({
  'GET /api/quarantaine': () =>
    json(200, [lot({}), lot({ lotId: 3, produitNom: 'Paracétamol 1 g', lotNumero: 'VIEUX', datePeremption: '2020-01-31', perime: true })]),
  'GET /api/lots/bloques': () => json(200, [BLOQUE]),
  'GET /api/quarantaine/operations': () => json(200, { content: [], total: 0, page: 0, size: 20 }),
  ...extra,
})

describe('QuarantainePage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('libère une quantité avec sa raison ; un lot périmé ne peut être que détruit', async () => {
    const fetchMock = mockFetch(routes({ 'POST /api/quarantaine/liberations': () => new Response(null, { status: 204 }) }))
    rendre(<QuarantainePage />, { role: 'PHARMACIEN' })
    const ligneVieux = (await screen.findByText('Paracétamol 1 g')).closest('tr') as HTMLElement
    expect(within(ligneVieux).getByRole('button', { name: 'Libérer' })).toBeDisabled()

    const ligne = screen.getByText('Seringue 5 ml').closest('tr') as HTMLElement
    const user = userEvent.setup()
    await user.click(within(ligne).getByRole('button', { name: 'Libérer' }))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByLabelText(/Quantité/)).toHaveValue('12')
    await user.click(within(fenetre).getByRole('button', { name: 'Libérer' }))
    expect(within(fenetre).getByText('Indiquez la raison.')).toBeInTheDocument()
    await user.clear(within(fenetre).getByLabelText(/Quantité/))
    await user.type(within(fenetre).getByLabelText(/Quantité/), '5')
    await user.type(within(fenetre).getByLabelText(/Raison/), 'Contrôle conforme')
    await user.click(within(fenetre).getByRole('button', { name: 'Libérer' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/quarantaine/liberations')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/quarantaine/liberations')[0][1] as RequestInit).body))).toEqual({
      lotId: 2,
      quantite: 5,
      motif: 'Contrôle conforme',
    })
  })

  it('montre où reste un lot bloqué et le débloque après confirmation', async () => {
    const fetchMock = mockFetch(routes({ 'POST /api/lots/9/deblocage': () => new Response(null, { status: 204 }) }))
    rendre(<QuarantainePage />, { role: 'PHARMACIEN' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Lots bloqués' }))
    expect(await screen.findByText('Rappel du fabricant')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Débloquer' }))
    const confirmation = screen.getByRole('dialog')
    expect(within(confirmation).getByText(/Amoxicilline 1 g, lot RAPPEL, pourra de nouveau/)).toBeInTheDocument()
    await user.click(within(confirmation).getByRole('button', { name: 'Débloquer' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/lots/9/deblocage')).toHaveLength(1))
  })

  it('la consultation voit la quarantaine sans pouvoir agir', async () => {
    mockFetch(routes())
    rendre(<QuarantainePage />, { role: 'CONSULTATION' })
    expect(await screen.findByText('Seringue 5 ml')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Libérer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Détruire' })).not.toBeInTheDocument()
  })
})
