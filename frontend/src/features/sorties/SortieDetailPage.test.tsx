import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { SortieDto } from './api'
import SortieDetailPage from './SortieDetailPage'

const SORTIE: SortieDto = {
  id: 12,
  numero: 'SOR-2026-00012',
  date: '2026-12-08T10:00:00+01:00',
  emplacementId: 5,
  pharmacie: 'Chirurgie – Bloc 1',
  demandeurType: 'INFIRMIER',
  personnelId: 8,
  demandeurNom: 'Amrani',
  patientNom: null,
  numeroDossier: null,
  serviceId: 4,
  service: 'Chirurgie',
  motif: 'Chariot de soins',
  note: null,
  creePar: 'bloc1',
  lignes: [
    {
      id: 1,
      produitId: 3,
      produitCode: 'P00003',
      produitNom: 'Seringue 5 ml',
      formeDosage: null,
      uniteBase: 'pièce',
      quantiteDemandee: 10,
      quantiteRemise: 6,
      lots: [{ id: 30, lotId: 2, numeroLot: 'LOIN', datePeremption: '2031-01-31', quantite: 6, quantiteRetournee: 0 }],
    },
  ],
  retours: [],
}

const afficher = (role: 'SATELLITE' | 'PHARMACIEN') =>
  rendre(<SortieDetailPage />, { role, route: '/sorties/12', chemin: '/sorties/:id' })

describe('SortieDetailPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('affiche la remise partielle et enregistre un retour du service', async () => {
    const fetchMock = mockFetch({
      'GET /api/sorties/12': () => json(200, SORTIE),
      'POST /api/sorties/12/retours': () => json(200, SORTIE),
    })
    afficher('SATELLITE')
    expect(await screen.findByText(/Remise partielle/)).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Enregistrer un retour' }))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByLabelText(/Rendu par/)).toHaveValue('Amrani')
    await user.click(within(fenetre).getByRole('button', { name: 'Enregistrer le retour' }))
    expect(within(fenetre).getByText('Indiquez au moins une quantité rendue.')).toBeInTheDocument()

    await user.type(within(fenetre).getByLabelText('Quantité rendue, Seringue 5 ml LOIN'), '2')
    await user.selectOptions(within(fenetre).getByLabelText('État, Seringue 5 ml LOIN'), 'Ouvert')
    await user.type(within(fenetre).getByLabelText('Motif, Seringue 5 ml LOIN'), 'Non utilisé')
    await user.click(within(fenetre).getByRole('button', { name: 'Enregistrer le retour' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/sorties/12/retours')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/sorties/12/retours')[0][1] as RequestInit).body))).toEqual({
      renduPar: 'Amrani',
      lignes: [{ lotSortieId: 30, quantite: 2, etat: 'OUVERT', motif: 'Non utilisé' }],
    })
  })

  it("la centrale consulte sans pouvoir enregistrer de retour", async () => {
    mockFetch({ 'GET /api/sorties/12': () => json(200, SORTIE) })
    afficher('PHARMACIEN')
    expect(await screen.findByText('Chariot de soins')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enregistrer un retour' })).not.toBeInTheDocument()
  })
})
