import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '../../auth/AuthContext'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { DemandeDto, LigneDemandeDto, LigneEnvoiDto } from './api'
import DemandeCentralePage from './DemandeCentralePage'

const ligne = (l: Partial<LigneDemandeDto> = {}): LigneDemandeDto => ({
  id: 11,
  produitId: 3,
  produitCode: 'P00003',
  produitNom: 'Seringue 5 ml',
  formeDosage: null,
  uniteBase: 'pièce',
  unitesParBoite: 100,
  quantiteDemandee: 250,
  quantiteAccordee: null,
  motif: null,
  motifTexte: null,
  quantiteEnvoyee: 0,
  stockCentral: 1200,
  ...l,
})

const demande = (d: Partial<DemandeDto> = {}): DemandeDto => ({
  id: 7,
  numero: 'DEM-2026-00007',
  emplacementId: 5,
  emplacementNom: 'Chirurgie – Bloc 1',
  statut: 'ENVOYEE',
  urgent: true,
  note: null,
  motifRefus: null,
  creePar: 'Bloc opératoire 1',
  creeLe: '2026-12-08T09:00:00+01:00',
  envoyeeLe: '2026-12-08T09:05:00+01:00',
  valideePar: null,
  valideeLe: null,
  expedieePar: null,
  expedieeLe: null,
  recuePar: null,
  recueLe: null,
  clotureeLe: null,
  lignes: [ligne()],
  envois: [],
  ...d,
})

type Utilisateur = ReturnType<typeof userEvent.setup>

function afficher(d: DemandeDto, role: Role = 'PHARMACIEN') {
  const fetchMock = mockFetch({
    'GET /api/demandes/7': () => json(200, d),
    'POST /api/demandes/7/valider': () => json(200, { ...d, statut: 'VALIDEE' }),
    'POST /api/demandes/7/refuser': () => json(200, { ...d, statut: 'REFUSEE' }),
  })
  rendre(<DemandeCentralePage />, { role, route: '/demandes-pharmacies/7', chemin: '/demandes-pharmacies/:id' })
  return fetchMock
}

async function accorder(user: Utilisateur, quantite: string) {
  const champ = await screen.findByLabelText('Quantité accordée, Seringue 5 ml')
  expect(champ).toHaveValue('250')
  await user.clear(champ)
  await user.click(champ)
  await user.paste(quantite)
}

describe('DemandeCentralePage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('valide en accordant moins, avec le motif', async () => {
    const fetchMock = afficher(demande())
    const user = userEvent.setup()
    expect(screen.queryByLabelText('Motif, Seringue 5 ml')).not.toBeInTheDocument()
    await accorder(user, '200')
    await user.selectOptions(screen.getByLabelText('Motif, Seringue 5 ml'), 'Stock insuffisant')
    await user.click(screen.getByRole('button', { name: 'Valider la demande' }))

    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/demandes/7/valider')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/demandes/7/valider')[0][1] as RequestInit).body))).toEqual({
      lignes: [{ ligneId: 11, quantiteAccordee: 200, motif: 'STOCK_INSUFFISANT', motifTexte: null }],
    })
  })

  it('exige le motif quand moins est accordé', async () => {
    afficher(demande())
    const user = userEvent.setup()
    await accorder(user, '200')
    expect(screen.getByRole('button', { name: 'Valider la demande' })).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Motif, Seringue 5 ml'), 'Autre')
    expect(screen.getByRole('button', { name: 'Valider la demande' })).toBeDisabled()
    await user.type(screen.getByLabelText('Précisez le motif, Seringue 5 ml'), 'Lot réservé')
    expect(screen.getByRole('button', { name: 'Valider la demande' })).toBeEnabled()
  })

  it('refuse plus que la quantité demandée', async () => {
    afficher(demande())
    const user = userEvent.setup()
    await accorder(user, '300')
    const rangee = screen.getByLabelText('Quantité accordée, Seringue 5 ml').closest('tr')!
    expect(within(rangee).getByText('Au plus 250 : la quantité demandée.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Valider la demande' })).toBeDisabled()
  })

  it('refuse la demande avec un motif', async () => {
    const fetchMock = afficher(demande())
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Refuser' }))
    const fenetre = screen.getByRole('dialog')
    const confirmer = within(fenetre).getByRole('button', { name: 'Refuser la demande' })
    expect(confirmer).toBeDisabled()
    await user.type(within(fenetre).getByLabelText(/Motif du refus/), 'Produit non référencé')
    await user.click(confirmer)

    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/demandes/7/refuser')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/demandes/7/refuser')[0][1] as RequestInit).body))).toEqual({
      motif: 'Produit non référencé',
    })
  })

  it('laisse la consultation en lecture seule', async () => {
    afficher(demande(), 'CONSULTATION')
    expect(await screen.findByText('Seringue 5 ml')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Valider la demande' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Refuser' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Quantité accordée, Seringue 5 ml')).not.toBeInTheDocument()
  })

  it('propose la préparation au préparateur une fois la demande validée', async () => {
    afficher(demande({ statut: 'VALIDEE', valideePar: 'Dr Benali', valideeLe: '2026-12-08T10:00:00+01:00', lignes: [ligne({ quantiteAccordee: 250 })] }), 'PREPARATEUR')
    expect(await screen.findByRole('link', { name: 'Préparer' })).toHaveAttribute('href', '/demandes-pharmacies/7/preparation')
    expect(screen.queryByRole('button', { name: 'Refuser' })).not.toBeInTheDocument()
  })

  it('montre les lots envoyés et les écarts après expédition', async () => {
    const envoi: LigneEnvoiDto = {
      id: 90,
      ligneDemandeId: 11,
      produitId: 3,
      produitNom: 'Seringue 5 ml',
      uniteBase: 'pièce',
      unitesParBoite: 100,
      lotId: 4,
      numeroLot: 'SR2201',
      datePeremption: '2028-03-31',
      codeLot: 'L000004',
      quantiteEnvoyee: 250,
      quantiteRecue: 240,
      motif: 'ENDOMMAGE',
      motifTexte: null,
      traitement: null,
      traitementMotif: null,
      traitePar: null,
      traiteLe: null,
    }
    afficher(
      demande({
        statut: 'RECUE_ECART',
        expedieeLe: '2026-12-08T11:00:00+01:00',
        recueLe: '2026-12-08T12:00:00+01:00',
        lignes: [ligne({ quantiteAccordee: 250, quantiteEnvoyee: 250 })],
        envois: [envoi],
      }),
    )
    const rangee = (await screen.findByText('SR2201')).closest('tr')!
    expect(within(rangee).getByText('10 pièces')).toBeInTheDocument()
    expect(within(rangee).getByText('Endommagé')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bon de transfert' })).toBeInTheDocument()
  })
})
