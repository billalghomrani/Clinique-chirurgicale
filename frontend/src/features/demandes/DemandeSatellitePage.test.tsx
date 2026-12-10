import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import type { DemandeDto, LigneDemandeDto } from './api'
import DemandeSatellitePage from './DemandeSatellitePage'

const ligne = (l: Partial<LigneDemandeDto> = {}): LigneDemandeDto => ({
  id: 70,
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
  urgent: false,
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

function afficher(d: DemandeDto) {
  mockFetch({ 'GET /api/demandes/7': () => json(200, d), 'GET /api/demandes/produits': () => json(200, []) })
  rendre(<DemandeSatellitePage />, { role: 'SATELLITE', route: '/demandes/7', chemin: '/demandes/:id' })
}

describe('DemandeSatellitePage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('montre le motif du refus', async () => {
    afficher(demande({ statut: 'REFUSEE', motifRefus: 'Produit disponible au Bloc 2, demandez-le-lui.' }))
    expect(await screen.findByText(/Produit disponible au Bloc 2, demandez-le-lui\./)).toBeInTheDocument()
    expect(screen.getByText('Refusée')).toBeInTheDocument()
  })

  it('explique une quantité accordée inférieure à la demande', async () => {
    afficher(
      demande({
        statut: 'VALIDEE',
        valideePar: 'Dr Benali',
        valideeLe: '2026-12-08T10:00:00+01:00',
        lignes: [ligne({ quantiteAccordee: 200, motif: 'STOCK_INSUFFISANT' })],
      }),
    )
    const rangee = (await screen.findByText('Seringue 5 ml')).closest('tr')!
    expect(within(rangee).getByText('2 boîtes + 50 pièces')).toBeInTheDocument()
    expect(within(rangee).getByText('2 boîtes')).toBeInTheDocument()
    expect(within(rangee).getByText('Stock insuffisant')).toBeInTheDocument()
    expect(screen.getByText('Dr Benali')).toBeInTheDocument()
  })

  it("propose la réception et le bon de transfert d'une demande expédiée", async () => {
    afficher(
      demande({
        statut: 'EXPEDIEE',
        expedieePar: 'Karim Saidi',
        expedieeLe: '2026-12-08T11:00:00+01:00',
        lignes: [ligne({ quantiteAccordee: 250, quantiteEnvoyee: 250 })],
      }),
    )
    expect(await screen.findByRole('link', { name: 'Réceptionner' })).toHaveAttribute('href', '/a-receptionner/7')
    expect(screen.getByRole('button', { name: 'Bon de transfert' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Annuler la demande' })).not.toBeInTheDocument()
  })

  it("permet d'annuler une demande envoyée, pas encore validée", async () => {
    afficher(demande())
    expect(await screen.findByRole('button', { name: 'Annuler la demande' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Réceptionner' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bon de transfert' })).not.toBeInTheDocument()
  })

  it('ouvre le brouillon en saisie', async () => {
    afficher(demande({ statut: 'BROUILLON', envoyeeLe: null }))
    expect(await screen.findByLabelText('Quantité, Seringue 5 ml')).toHaveValue('250')
    expect(screen.getByRole('button', { name: 'Envoyer à la pharmacie centrale' })).toBeInTheDocument()
  })
})
