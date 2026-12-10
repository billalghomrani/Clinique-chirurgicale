import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { envoi } from '../../test/demandes'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { DemandeDto } from './api'
import ReceptionEnvoiPage from './ReceptionEnvoiPage'

const CLE = 'pharma.reception-envoi.v1.1.7'
const SERINGUE = { id: 3, code: 'P00003', nom: 'Seringue 5 ml', uniteBase: 'pièce', unitesParBoite: 100, prixAchat: 12 }

const demande = (d: Partial<DemandeDto> = {}): DemandeDto => ({
  id: 7,
  numero: 'DEM-2026-00007',
  emplacementId: 5,
  emplacementNom: 'Chirurgie – Bloc 1',
  statut: 'EXPEDIEE',
  urgent: false,
  note: null,
  motifRefus: null,
  creePar: 'Bloc opératoire 1',
  creeLe: '2026-12-08T09:00:00+01:00',
  envoyeeLe: '2026-12-08T09:05:00+01:00',
  valideePar: 'Dr Benali',
  valideeLe: '2026-12-08T10:00:00+01:00',
  expedieePar: 'Karim Saidi',
  expedieeLe: '2026-12-08T11:00:00+01:00',
  recuePar: null,
  recueLe: null,
  clotureeLe: null,
  lignes: [],
  envois: [envoi()],
  ...d,
})

const interne = { type: 'INTERNE', valeurBrute: 'L00000042', cleProduit: null, produit: SERINGUE, numeroLot: 'SR2201', datePeremption: '2028-03-31', numeroSerie: null, lotId: 42, complet: true }

function serveur(d: DemandeDto, code: unknown = interne) {
  return mockFetch({
    'GET /api/demandes/7': () => json(200, d),
    'GET /api/codes/decoder': () => json(200, code),
    'POST /api/demandes/7/receptionner': () => json(200, { ...d, statut: 'RECUE', recueLe: '2026-12-08T15:00:00+01:00' }),
  })
}

const afficher = () => rendre(<ReceptionEnvoiPage />, { role: 'SATELLITE', route: '/a-receptionner/7', chemin: '/a-receptionner/:id' })
const RECU = 'Reçu, Seringue 5 ml, lot SR2201'

async function scanner(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Lecture de code-barres'), 'L00000042{Enter}')
}

describe('ReceptionEnvoiPage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('confirme une réception conforme', async () => {
    const fetchMock = serveur(demande())
    afficher()
    const user = userEvent.setup()
    await screen.findByLabelText(RECU)
    for (const attendu of ['100', '200', '250']) {
      await scanner(user)
      await waitFor(() => expect(screen.getByLabelText(RECU)).toHaveValue(attendu))
    }
    await user.click(screen.getByRole('button', { name: 'Confirmer la réception' }))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByText('Tout est conforme. Confirmer la réception ?')).toBeInTheDocument()
    await user.click(within(fenetre).getByRole('button', { name: 'Confirmer la réception' }))

    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/demandes/7/receptionner')).toHaveLength(1))
    const post = appels(fetchMock, 'POST', '/api/demandes/7/receptionner')[0]
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({
      lignes: [{ ligneEnvoiId: 21, quantiteRecue: 250, motif: null, motifTexte: null }],
    })
    expect(localStorage.getItem(CLE)).toBeNull()
  })

  it("demande un motif pour chaque écart avant d'envoyer", async () => {
    const fetchMock = serveur(demande())
    afficher()
    const user = userEvent.setup()
    const recu = await screen.findByLabelText(RECU)
    await user.clear(recu)
    await user.type(recu, '240')
    await user.click(screen.getByRole('button', { name: 'Confirmer la réception' }))

    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByText('10 pièces')).toBeInTheDocument()
    const confirmer = within(fenetre).getByRole('button', { name: 'Confirmer la réception' })
    expect(confirmer).toBeDisabled()
    await user.selectOptions(within(fenetre).getByLabelText('Motif, Seringue 5 ml, lot SR2201'), 'Manquant')
    expect(confirmer).toBeEnabled()
    await user.click(confirmer)

    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/demandes/7/receptionner')).toHaveLength(1))
    const post = appels(fetchMock, 'POST', '/api/demandes/7/receptionner')[0]
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({
      lignes: [{ ligneEnvoiId: 21, quantiteRecue: 240, motif: 'MANQUANT', motifTexte: null }],
    })
  })

  it("signale un lot qui ne fait pas partie de l'envoi", async () => {
    serveur(demande(), { ...interne, type: 'GS1', numeroLot: 'X9', lotId: null })
    afficher()
    const user = userEvent.setup()
    await screen.findByLabelText(RECU)
    await scanner(user)
    expect(await screen.findByText('Ce lot ne fait pas partie de cet envoi')).toBeInTheDocument()
    expect(screen.getByLabelText(RECU)).toHaveValue('0')
  })

  it('sélectionne le reçu du lot scanné, et un scan lu dans ce champ reste un scan', async () => {
    serveur(demande())
    afficher()
    const user = userEvent.setup()
    await screen.findByLabelText(RECU)
    await scanner(user)
    const recu = screen.getByLabelText(RECU)
    await waitFor(() => expect(recu).toHaveFocus())
    expect(recu).toHaveValue('100')
    await user.keyboard('L00000042{Enter}')
    await waitFor(() => expect(recu).toHaveValue('200'))
    await waitFor(() => expect(recu).toHaveFocus())
    await user.keyboard('180{Enter}')
    expect(recu).toHaveValue('180')
    expect(screen.getByLabelText('Lecture de code-barres')).toHaveFocus()
  })

  it("garde le séparateur GS1 d'une lecture tapée dans le champ reçu", async () => {
    const fetchMock = serveur(demande())
    afficher()
    const user = userEvent.setup()
    await screen.findByLabelText(RECU)
    await scanner(user)
    const recu = screen.getByLabelText(RECU)
    await waitFor(() => expect(recu).toHaveFocus())
    await user.keyboard('010376012345001010SR2201')
    await user.keyboard('{Control>}]{/Control}')
    await user.keyboard('17280331{Enter}')
    await waitFor(() => expect(recu).toHaveValue('200'))
    const lus = appels(fetchMock, 'GET', '/api/codes/decoder').map(([url]) => new URL(String(url), 'http://localhost').searchParams.get('valeur'))
    expect(lus.at(-1)).toBe('010376012345001010SR220117280331')
  })

  it('rend la main au champ de lecture après une lecture tapée dans le champ reçu', async () => {
    serveur(demande(), { type: 'INVALIDE', valeurBrute: 'XYZ123', cleProduit: null, produit: null, numeroLot: null, datePeremption: null, numeroSerie: null, lotId: null, complet: false })
    afficher()
    const user = userEvent.setup()
    const recu = await screen.findByLabelText(RECU)
    await user.clear(recu)
    await user.keyboard('XYZ123{Enter}')
    expect(await screen.findByText(/XYZ123/)).toBeInTheDocument()
    expect(screen.getByLabelText('Lecture de code-barres')).toHaveFocus()
    expect(recu).toHaveValue('0')
  })

  it('reprend la réception gardée sur ce poste', async () => {
    localStorage.setItem(CLE, JSON.stringify({ 21: 150 }))
    serveur(demande())
    afficher()
    expect(await screen.findByLabelText(RECU)).toHaveValue('150')
  })

  it("efface la réception gardée d'un envoi déjà réceptionné", async () => {
    localStorage.setItem(CLE, JSON.stringify({ 21: 150 }))
    serveur(demande({ statut: 'RECUE', recueLe: '2026-12-08T15:00:00+01:00' }))
    afficher()
    expect(await screen.findByText('Cet envoi a déjà été réceptionné.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /DEM-2026-00007/ })).toHaveAttribute('href', '/demandes/7')
    expect(localStorage.getItem(CLE)).toBeNull()
  })
})
