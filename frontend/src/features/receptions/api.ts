import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'
import type { LigneEtiquette } from '../etiquettes/api'
import type { ProduitResume } from '../produits/api'

export type BarcodeType = 'INTERNE' | 'GS1' | 'HIBC' | 'HIBC_SECONDAIRE' | 'SIMPLE' | 'INVALIDE'

/** Résultat de GET /api/codes/decoder (miroir de DecodageResponse). */
export type Decodage = {
  type: BarcodeType
  valeurBrute: string
  cleProduit: string | null
  produit: ProduitResume | null
  numeroLot: string | null
  datePeremption: string | null
  numeroSerie: string | null
  lotId: number | null
  complet: boolean
}

export type CodeSource = 'GS1_AVEC_LOT' | 'HIBC_AVEC_LOT' | 'ETIQUETTE_INTERNE' | 'CODE_FIXE' | 'SANS_CODE'
export type ModeQuantite = 'BOITE' | 'UNITE'

export type LigneReceptionReq = {
  produitId: number
  numeroLot: string
  datePeremption: string
  mode: ModeQuantite
  quantite: number
  prixUnitaire: number
  codeSource: CodeSource
}

export type CreerReceptionReq = {
  fournisseurId: number
  numeroBl: string | null
  dateReception: string
  lignes: LigneReceptionReq[]
  /** Bon de demande livré par cette réception, ou null (achat urgent sans bon). */
  bonDemandeId: number | null
}

export type LigneReceptionDto = {
  id: number
  produitId: number
  produitCode: string
  produitNom: string
  lotId: number
  numeroLot: string
  datePeremption: string
  quantiteUnites: number
  nombreBoites: number
  prixAchatUnitaire: number
  codeSource: CodeSource
  etiquettesRequises: boolean
  /** Produit reçu que le bon rattaché ne demandait pas. */
  horsBon: boolean
}

export type ReceptionDto = {
  id: number
  numero: string
  dateReception: string
  fournisseurId: number
  fournisseurNom: string
  numeroBl: string | null
  bonDemandeId: number | null
  bonDemandeNumero: string | null
  utilisateur: string
  lignes: LigneReceptionDto[]
}

export type ReceptionResumeDto = {
  id: number
  numero: string
  dateReception: string
  fournisseurNom: string
  numeroBl: string | null
  nombreLignes: number
  valeurTotale: number
  bonDemandeNumero: string | null
}

export const useReceptions = (page: number, size = 20) =>
  useQuery({
    queryKey: ['receptions', 'liste', page, size],
    queryFn: () => apiFetch<PageResponse<ReceptionResumeDto>>(`/api/receptions?page=${page}&size=${size}`),
    placeholderData: keepPreviousData,
  })

export const useReception = (id: number) =>
  useQuery({ queryKey: ['receptions', 'detail', id], queryFn: () => apiFetch<ReceptionDto>(`/api/receptions/${id}`) })

export const decoder = (valeur: string) => apiFetch<Decodage>(`/api/codes/decoder?valeur=${encodeURIComponent(valeur)}`)

export const creerReception = (req: CreerReceptionReq) =>
  apiFetch<ReceptionDto>('/api/receptions', { method: 'POST', json: req })

/** Lignes d'une réception à proposer à l'impression : une étiquette par boîte reçue. */
export const lignesEtiquettesReception = (r: ReceptionDto): LigneEtiquette[] =>
  r.lignes.map((l) => ({
    cle: String(l.id),
    lotId: l.lotId,
    produitNom: l.produitNom,
    numeroLot: l.numeroLot,
    datePeremption: l.datePeremption,
    nombre: l.nombreBoites,
    requise: l.etiquettesRequises,
  }))
