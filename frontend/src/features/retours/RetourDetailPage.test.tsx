import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { LigneRetourDto, RetourDto } from './api'
import RetourDetailPage from './RetourDetailPage'

const ligne = (x: Partial<LigneRetourDto>): LigneRetourDto => ({
  id: 1,
  produitId: 3,
  produitCode: 'P00003',
  produitNom: 'Seringue 5 ml',
  formeDosage: null,
  uniteBase: 'pièce',
  lotId: 2,
  lotNumero: 'LOIN',
  datePeremption: '2031-01-31',
  perime: false,
  bloque: false,
  quantite: 10,
  valeur: 50,
  etat: 'INTACT',
  motif: 'Surplus, non utilisé',
  decision: null,
  decisionMotif: null,
  ...x,
})

const RETOUR: RetourDto = {
  id: 7,
  numero: 'RET-2026-00007',
  emplacementId: 5,
  pharmacie: 'Chirurgie – Bloc 1',
  statut: 'ENVOYE',
  note: 'Fin du stock tampon',
  date: '2026-12-08T10:00:00+01:00',
  creePar: 'bloc1',
  traiteLe: null,
  traitePar: null,
  lignes: [
    ligne({}),
    ligne({ id: 2, lotId: 3, produitNom: 'Paracétamol 1 g', lotNumero: 'VIEUX', datePeremption: '2020-01-31', perime: true, quantite: 4, motif: 'Périmé' }),
  ],
}

const afficher = (role: 'SATELLITE' | 'PHARMACIEN' | 'CONSULTATION') =>
  rendre(<RetourDetailPage />, { role, route: '/retours/7', chemin: '/retours/:id' })

describe('RetourDetailPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('le pharmacien décide lot par lot ; un lot périmé ne peut pas être accepté', async () => {
    const fetchMock = mockFetch({
      'GET /api/retours/7': () => json(200, RETOUR),
      'POST /api/retours/7/traitement': () => json(200, { ...RETOUR, statut: 'TRAITE' }),
    })
    afficher('PHARMACIEN')
    const perime = await screen.findByRole('radiogroup', { name: 'Décision pour Paracétamol 1 g, lot VIEUX' })
    expect(within(perime).getByRole('radio', { name: 'Accepter' })).toBeDisabled()
    expect(within(perime).getByRole('radio', { name: 'Détruire' })).toBeChecked()
    expect(screen.getByText('Périmé : il ne peut pas être remis en stock.')).toBeInTheDocument()
    const intact = screen.getByRole('radiogroup', { name: 'Décision pour Seringue 5 ml, lot LOIN' })
    expect(within(intact).getByRole('radio', { name: 'Accepter' })).toBeChecked()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Enregistrer les décisions' }))
    expect(screen.getByText('Indiquez pourquoi le produit est détruit.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const motifs = screen.getAllByRole('textbox')
    await user.type(motifs[1], 'Périmé depuis 2020')
    await user.click(screen.getByRole('button', { name: 'Enregistrer les décisions' }))
    const confirmation = screen.getByRole('dialog')
    expect(within(confirmation).getByText('1 lot remis en stock')).toBeInTheDocument()
    expect(within(confirmation).getByText('1 lot détruit')).toBeInTheDocument()
    await user.click(within(confirmation).getByRole('button', { name: 'Confirmer les décisions' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/retours/7/traitement')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/retours/7/traitement')[0][1] as RequestInit).body))).toEqual({
      lignes: [
        { ligneId: 1, decision: 'ACCEPTE', motif: null },
        { ligneId: 2, decision: 'DETRUIT', motif: 'Périmé depuis 2020' },
      ],
    })
  })

  it('la pharmacie satellite suit le retour sans pouvoir décider', async () => {
    mockFetch({ 'GET /api/retours/7': () => json(200, RETOUR) })
    afficher('SATELLITE')
    expect(await screen.findByText('En attente de la centrale')).toBeInTheDocument()
    expect(screen.getByText(/Les produits sont comptés « en transit »/)).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(screen.getAllByText('En attente')).toHaveLength(2)
  })

  it('affiche les décisions prises une fois le retour traité', async () => {
    mockFetch({
      'GET /api/retours/7': () =>
        json(200, {
          ...RETOUR,
          statut: 'TRAITE',
          traiteLe: '2026-12-08T11:00:00+01:00',
          traitePar: 'Pharmacien',
          lignes: [ligne({ decision: 'REFUSE', decisionMotif: 'Non conforme' })],
        }),
    })
    afficher('CONSULTATION')
    expect(await screen.findByText('Traité')).toBeInTheDocument()
    expect(screen.getByText('Refuser')).toBeInTheDocument()
    expect(screen.getByText('Non conforme')).toBeInTheDocument()
  })
})
