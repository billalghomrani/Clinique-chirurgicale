import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiBlob, apiFetch, type PageResponse } from '../../api/client'
import { ouvrirPdf } from '../../api/pdf'
import type { ModeQuantite } from '../receptions/api'

export type StatutBon = 'BROUILLON' | 'ENVOYE' | 'RECU_PARTIEL' | 'RECU' | 'CLOTURE' | 'ANNULE'

export const STATUTS_BON: StatutBon[] = ['BROUILLON', 'ENVOYE', 'RECU_PARTIEL', 'RECU', 'CLOTURE', 'ANNULE']

/** Ligne d'un bon ; quantités reçue et restante en unités de base, sur toutes les réceptions liées. */
export type LigneBonDto = {
  id: number
  produitId: number
  produitCode: string
  produitNom: string
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  mode: ModeQuantite
  quantite: number
  quantiteUnites: number
  recuUnites: number
  resteUnites: number
}

export type ReceptionLieeDto = { id: number; numero: string; dateReception: string }

export type BonDto = {
  id: number
  numero: string
  dateBon: string
  dateEnvoi: string | null
  statut: StatutBon
  fournisseurId: number | null
  fournisseurNom: string | null
  note: string | null
  creePar: string
  lignes: LigneBonDto[]
  receptions: ReceptionLieeDto[]
}

export type BonResumeDto = {
  id: number
  numero: string
  dateBon: string
  dateEnvoi: string | null
  statut: StatutBon
  fournisseurNom: string | null
  nombreLignes: number
}

export type LigneBonReq = { produitId: number; mode: ModeQuantite; quantite: number }

export type BonReq = {
  numero: string
  dateBon: string
  fournisseurId: number | null
  note: string | null
  lignes: LigneBonReq[]
}

export type BonsParams = { statuts?: StatutBon[]; fournisseurId?: number; q?: string; page?: number; size?: number }

export const CLES_BONS = {
  tous: ['bons'] as const,
  liste: (params: BonsParams) => ['bons', 'liste', params] as const,
  detail: (id: number) => ['bons', 'detail', id] as const,
}

function requete({ statuts, fournisseurId, q, page, size }: BonsParams): string {
  const p = new URLSearchParams()
  statuts?.forEach((s) => p.append('statut', s))
  if (fournisseurId !== undefined) p.set('fournisseurId', String(fournisseurId))
  if (q) p.set('q', q)
  if (page !== undefined) p.set('page', String(page))
  if (size !== undefined) p.set('size', String(size))
  return p.toString()
}

export const useBons = (params: BonsParams, actif = true) =>
  useQuery({
    queryKey: CLES_BONS.liste(params),
    queryFn: () => apiFetch<PageResponse<BonResumeDto>>(`/api/bons-demande?${requete(params)}`),
    placeholderData: keepPreviousData,
    enabled: actif,
  })

export const useBon = (id: number, actif = true) =>
  useQuery({ queryKey: CLES_BONS.detail(id), queryFn: () => apiFetch<BonDto>(`/api/bons-demande/${id}`), enabled: actif })

export const creerBon = (req: BonReq) => apiFetch<BonDto>('/api/bons-demande', { method: 'POST', json: req })
export const modifierBon = (id: number, req: BonReq) =>
  apiFetch<BonDto>(`/api/bons-demande/${id}`, { method: 'PUT', json: req })
export const choisirFournisseurBon = (id: number, fournisseurId: number) =>
  apiFetch<BonDto>(`/api/bons-demande/${id}/fournisseur`, { method: 'PUT', json: { fournisseurId } })
export const envoyerBon = (id: number) => apiFetch<BonDto>(`/api/bons-demande/${id}/envoyer`, { method: 'POST' })
export const annulerBon = (id: number) => apiFetch<BonDto>(`/api/bons-demande/${id}/annuler`, { method: 'POST' })
export const cloturerBon = (id: number) => apiFetch<BonDto>(`/api/bons-demande/${id}/cloturer`, { method: 'POST' })

/** Bon imprimé au modèle de l'établissement ; un brouillon sort en aperçu. */
export const ouvrirPdfBon = (id: number, numero: string) =>
  ouvrirPdf(() => apiBlob(urlPdfBon(id)), `${numero}.pdf`)

export type SourcePrix = 'RECEPTION' | 'TARIF' | 'INCONNU'
export type SourceDelai = 'HISTORIQUE' | 'HABITUEL' | 'INCONNU'

/** Prix d'une ligne du bon chez un fournisseur, dans le mode de la ligne (boîte ou unité). */
export type PrixLigneDto = {
  ligneId: number
  produitId: number
  prixUnitaire: number | null
  source: SourcePrix
  montant: number | null
}

export type FournisseurSuggereDto = {
  fournisseurId: number
  nom: string
  lignesCouvertes: number
  lignesSansPrix: number
  totalEstime: number
  delaiJours: number | null
  sourceDelai: SourceDelai
  derniereLivraison: string | null
  moinsCher: boolean
  plusRapide: boolean
  partiel: boolean
  lignes: PrixLigneDto[]
}

export type SuggestionDto = { nombreLignes: number; fournisseurs: FournisseurSuggereDto[] }

export const CLE_SUGGESTION = (id: number) => ['bons', 'suggestion', id] as const

/** Fournisseurs comparés pour ce bon : couverture, total estimé, délai, dernière livraison. */
/**
 * Comparaison des fournisseurs, recalculée à chaque ouverture et jamais gardée en cache : le bon a pu être
 * modifié entre-temps, et un choix fait sur une ancienne comparaison serait fait sur de mauvais chiffres.
 */
export const useSuggestion = (id: number, actif = true) =>
  useQuery({
    queryKey: CLE_SUGGESTION(id),
    queryFn: () => apiFetch<SuggestionDto>(`/api/bons-demande/${id}/suggestion`),
    enabled: actif,
    staleTime: 0,
    gcTime: 0,
  })

export const urlPdfBon = (id: number) => `/api/bons-demande/${id}/pdf`
