import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { DemandeDto } from './api'
import PreparationPage from './PreparationPage'

const CLE = 'pharma.preparation.v1.1.7'

const demande = (d: Partial<DemandeDto> = {}): DemandeDto => ({
  id: 7,
  numero: 'DEM-2026-00007',
  emplacementId: 5,
  emplacementNom: 'Chirurgie – Bloc 1',
  statut: 'VALIDEE',
  urgent: false,
  note: null,
  motifRefus: null,
  creePar: 'Bloc opératoire 1',
  creeLe: '2026-12-08T09:00:00+01:00',
  envoyeeLe: '2026-12-08T09:05:00+01:00',
  valideePar: 'Dr Benali',
  valideeLe: '2026-12-08T10:00:00+01:00',
  expedieePar: null,
  expedieeLe: null,
  recuePar: null,
  recueLe: null,
  clotureeLe: null,
  lignes: [
    {
      id: 11,
      produitId: 3,
      produitCode: 'P00003',
      produitNom: 'Seringue 5 ml',
      formeDosage: null,
      uniteBase: 'pièce',
      unitesParBoite: 100,
      quantiteDemandee: 250,
      quantiteAccordee: 250,
      motif: null,
      motifTexte: null,
      quantiteEnvoyee: 0,
      stockCentral: 1000,
    },
  ],
  envois: [],
  ...d,
})

const SERINGUE = { id: 3, code: 'P00003', nom: 'Seringue 5 ml', uniteBase: 'pièce', unitesParBoite: 100, prixAchat: 12 }
const decodage = (numeroLot: string | null, lotId: number | null) => ({
  type: 'GS1',
  valeurBrute: '01040063813339311710' + (numeroLot ?? ''),
  cleProduit: '04006381333931',
  produit: SERINGUE,
  numeroLot,
  datePeremption: numeroLot ? '2028-03-31' : null,
  numeroSerie: null,
  lotId,
  complet: true,
})

function serveur(d: DemandeDto, code = decodage('SR2201', 42)) {
  return mockFetch({
    'GET /api/demandes/7': () => json(200, d),
    'GET /api/demandes/7/lots-centraux': () =>
      json(200, [{ produitId: 3, lotId: 42, numeroLot: 'SR2201', datePeremption: '2028-03-31', quantite: 1000 }]),
    'GET /api/codes/decoder': () => json(200, code),
    'POST /api/demandes/7/expedier': () => json(200, { ...d, statut: 'EXPEDIEE', expedieeLe: '2026-12-08T11:00:00+01:00' }),
  })
}

const afficher = () =>
  rendre(<PreparationPage />, { role: 'PREPARATEUR', route: '/demandes-pharmacies/7/preparation', chemin: '/demandes-pharmacies/:id/preparation' })

async function scanner(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Lecture de code-barres'), '0104006381333931{Enter}')
}

describe('PreparationPage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it("confirme l'envoi d'une préparation incomplète, puis propose le bon de transfert", async () => {
    const fetchMock = serveur(demande())
    afficher()
    const user = userEvent.setup()
    await scanner(user)
    expect(await screen.findByLabelText('Quantité du lot SR2201, Seringue 5 ml')).toHaveValue('100')
    await scanner(user)
    await waitFor(() => expect(screen.getByLabelText('Quantité du lot SR2201, Seringue 5 ml')).toHaveValue('200'))

    await user.click(screen.getByRole('button', { name: "Confirmer l'envoi" }))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByText('Le reste ne sera pas envoyé.')).toBeInTheDocument()
    expect(within(fenetre).getByText('Seringue 5 ml : accordé 2 boîtes + 50 pièces, préparé 2 boîtes')).toBeInTheDocument()
    await user.click(within(fenetre).getByRole('button', { name: 'Envoyer quand même' }))

    expect(await screen.findByRole('button', { name: 'Imprimer le bon de transfert' })).toBeInTheDocument()
    const post = appels(fetchMock, 'POST', '/api/demandes/7/expedier')
    expect(post).toHaveLength(1)
    expect(JSON.parse(String((post[0][1] as RequestInit).body))).toEqual({ lignes: [{ ligneDemandeId: 11, lotId: 42, quantite: 200 }] })
    expect(localStorage.getItem(CLE)).toBeNull()
  })

  it('reprend la préparation gardée sur ce poste', async () => {
    localStorage.setItem(CLE, JSON.stringify({ 11: [{ lotId: 42, numeroLot: 'SR2201', datePeremption: '2028-03-31', quantite: 150 }] }))
    serveur(demande())
    afficher()
    expect(await screen.findByLabelText('Quantité du lot SR2201, Seringue 5 ml')).toHaveValue('150')
  })

  it("refuse un lot inconnu de l'application au lieu de prendre un autre lot", async () => {
    serveur(demande(), decodage('X9', null))
    afficher()
    const user = userEvent.setup()
    await scanner(user)
    expect(await screen.findByText(/Ce lot n'est pas disponible à la pharmacie centrale/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Quantité du lot/)).not.toBeInTheDocument()
  })

  it("efface la préparation gardée d'une demande qui n'est plus à préparer", async () => {
    localStorage.setItem(CLE, JSON.stringify({ 11: [{ lotId: 42, numeroLot: 'SR2201', datePeremption: '2028-03-31', quantite: 150 }] }))
    serveur(demande({ statut: 'EXPEDIEE', expedieeLe: '2026-12-08T11:00:00+01:00' }))
    afficher()
    expect(await screen.findByText("Cette demande n'est plus à préparer.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /DEM-2026-00007/ })).toHaveAttribute('href', '/demandes-pharmacies/7')
    expect(localStorage.getItem(CLE)).toBeNull()
  })
})
