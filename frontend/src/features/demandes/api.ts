import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiBlob, apiFetch, type PageResponse } from '../../api/client'
import { ouvrirPdf } from '../../api/pdf'
import { useAuth } from '../../auth/AuthContext'
import type { LotCentral } from './preparation'

export type StatutDemande =
  | 'BROUILLON'
  | 'ENVOYEE'
  | 'VALIDEE'
  | 'EXPEDIEE'
  | 'RECUE'
  | 'RECUE_ECART'
  | 'CLOTUREE'
  | 'REFUSEE'
  | 'ANNULEE'
export type MotifAccord = 'STOCK_INSUFFISANT' | 'RUPTURE' | 'AUTRE'
export type MotifReception = 'MANQUANT' | 'ENDOMMAGE' | 'AUTRE'
export type TraitementEcart = 'RETOUR_CENTRAL' | 'PERTE'

/** {@code quantiteEnvoyee} : somme des lots envoyés ; {@code stockCentral} : quantité actuelle à la centrale. */
export type LigneDemandeDto = {
  id: number
  produitId: number
  produitCode: string
  produitNom: string
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  quantiteDemandee: number
  quantiteAccordee: number | null
  motif: MotifAccord | null
  motifTexte: string | null
  quantiteEnvoyee: number
  stockCentral: number
}

/** Un lot envoyé ; {@code codeLot} est le code imprimé sur le bon de transfert et scanné à la réception. */
export type LigneEnvoiDto = {
  id: number
  ligneDemandeId: number
  produitId: number
  produitNom: string
  uniteBase: string
  unitesParBoite: number
  lotId: number
  numeroLot: string
  datePeremption: string
  codeLot: string
  quantiteEnvoyee: number
  quantiteRecue: number | null
  motif: MotifReception | null
  motifTexte: string | null
  traitement: TraitementEcart | null
  traitementMotif: string | null
  traitePar: string | null
  traiteLe: string | null
}

export type DemandeDto = {
  id: number
  numero: string
  emplacementId: number
  emplacementNom: string
  statut: StatutDemande
  urgent: boolean
  note: string | null
  motifRefus: string | null
  creePar: string
  creeLe: string
  envoyeeLe: string | null
  valideePar: string | null
  valideeLe: string | null
  expedieePar: string | null
  expedieeLe: string | null
  recuePar: string | null
  recueLe: string | null
  clotureeLe: string | null
  lignes: LigneDemandeDto[]
  envois: LigneEnvoiDto[]
}

export type DemandeResumeDto = {
  id: number
  numero: string
  emplacementNom: string
  statut: StatutDemande
  urgent: boolean
  creeLe: string
  envoyeeLe: string | null
  expedieeLe: string | null
  nombreLignes: number
}

export type ProduitDemandableDto = {
  produitId: number
  code: string
  nom: string
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  quantiteCentrale: number
  /** Champs suivants : pour une pharmacie seulement (null côté centrale). */
  quantitePharmacie?: number | null
  seuilMin?: number | null
  seuilMax?: number | null
  quantiteSuggeree?: number | null
}

export type DemandeReq = { urgent: boolean; note: string | null; lignes: { produitId: number; quantite: number }[] }

/** Nombres affichés en pastille dans le menu, selon le rôle de la personne connectée. */
export type CompteursDto = { aTraiter: number; aReceptionner: number; ecarts: number; retours: number; inventaires: number; alertes?: number }

export type DemandesParams = { aTraiter?: boolean; statuts?: StatutDemande[]; emplacementId?: number; page?: number; size?: number }

/** Toute mutation d'une demande invalide CLES_DEMANDES.tout, ce qui rafraîchit aussi les compteurs. */
export const CLES_DEMANDES = {
  tout: ['demandes'] as const,
  compteurs: ['demandes', 'compteurs'] as const,
  liste: (p: DemandesParams) => ['demandes', 'liste', p] as const,
  detail: (id: number) => ['demandes', id] as const,
  produits: (q: string) => ['demandes', 'produits', q] as const,
}

export function useCompteurs() {
  const { me } = useAuth()
  return useQuery({
    queryKey: CLES_DEMANDES.compteurs,
    queryFn: () => apiFetch<CompteursDto>('/api/demandes/compteurs'),
    refetchInterval: 60_000,
    enabled: me !== null,
  })
}

function requeteListe(p: DemandesParams): string {
  const s = new URLSearchParams()
  if (p.aTraiter) s.set('aTraiter', 'true')
  for (const statut of p.statuts ?? []) s.append('statut', statut)
  if (p.emplacementId !== undefined) s.set('emplacementId', String(p.emplacementId))
  s.set('page', String(p.page ?? 0))
  s.set('size', String(p.size ?? 20))
  return s.toString()
}

export const useDemandes = (p: DemandesParams) =>
  useQuery({
    queryKey: CLES_DEMANDES.liste(p),
    queryFn: () => apiFetch<PageResponse<DemandeResumeDto>>(`/api/demandes?${requeteListe(p)}`),
    placeholderData: keepPreviousData,
  })

export const useDemande = (id: number) =>
  useQuery({ queryKey: CLES_DEMANDES.detail(id), queryFn: () => apiFetch<DemandeDto>(`/api/demandes/${id}`) })

export const useProduitsDemandables = (q: string) =>
  useQuery({
    queryKey: CLES_DEMANDES.produits(q.trim()),
    queryFn: () => apiFetch<ProduitDemandableDto[]>(`/api/demandes/produits?q=${encodeURIComponent(q.trim())}`),
    enabled: q.trim().length >= 2,
  })

export const creerDemande = (req: DemandeReq) => apiFetch<DemandeDto>('/api/demandes', { method: 'POST', json: req })
export const modifierDemande = (id: number, req: DemandeReq) =>
  apiFetch<DemandeDto>(`/api/demandes/${id}`, { method: 'PUT', json: req })
export const envoyerDemande = (id: number) => apiFetch<DemandeDto>(`/api/demandes/${id}/envoyer`, { method: 'POST' })
export const annulerDemande = (id: number) => apiFetch<DemandeDto>(`/api/demandes/${id}/annuler`, { method: 'POST' })

/** Bon de transfert A4 (une fois l'envoi confirmé), ouvert dans un onglet pour l'imprimer. */
export const ouvrirBonTransfert = (d: Pick<DemandeDto, 'id' | 'numero'>) =>
  ouvrirPdf(() => apiBlob(`/api/demandes/${d.id}/bon-transfert`), `bon-transfert-${d.numero}.pdf`)

/** Quantité accordée par ligne ; {@code motif} quand elle est inférieure à la demande ({@code motifTexte} pour AUTRE). */
export type AccordReq = { ligneId: number; quantiteAccordee: number; motif: MotifAccord | null; motifTexte: string | null }

export const validerDemande = (id: number, req: { lignes: AccordReq[] }) =>
  apiFetch<DemandeDto>(`/api/demandes/${id}/valider`, { method: 'POST', json: req })
export const refuserDemande = (id: number, motif: string) =>
  apiFetch<DemandeDto>(`/api/demandes/${id}/refuser`, { method: 'POST', json: { motif } })

/** Lots de la pharmacie centrale pour les produits de la demande, du plus proche de la péremption au plus lointain. */
export const useLotsCentraux = (demandeId: number) =>
  useQuery({
    queryKey: ['demandes', demandeId, 'lots-centraux'] as const,
    queryFn: () => apiFetch<LotCentral[]>(`/api/demandes/${demandeId}/lots-centraux`),
  })

export type ExpeditionReq = { lignes: { ligneDemandeId: number; lotId: number; quantite: number }[] }

/** Confirme l'envoi : les lots préparés quittent la pharmacie centrale. */
export const expedierDemande = (id: number, req: ExpeditionReq) =>
  apiFetch<DemandeDto>(`/api/demandes/${id}/expedier`, { method: 'POST', json: req })

export type ReceptionEnvoiReq = {
  lignes: { ligneEnvoiId: number; quantiteRecue: number; motif: MotifReception | null; motifTexte: string | null }[]
}

/** Confirme la réception d'un envoi : chaque lot envoyé reçoit une quantité, avec un motif quand il en manque. */
export const receptionnerDemande = (id: number, req: ReceptionEnvoiReq) =>
  apiFetch<DemandeDto>(`/api/demandes/${id}/receptionner`, { method: 'POST', json: req })

/** Lot reçu en moins par une pharmacie, en attente de règlement par le pharmacien. */
export type EcartDto = {
  ligneEnvoiId: number
  demandeId: number
  demandeNumero: string
  emplacementNom: string
  produitNom: string
  uniteBase: string
  unitesParBoite: number
  numeroLot: string
  datePeremption: string
  quantiteEnvoyee: number
  quantiteRecue: number
  ecart: number
  motif: MotifReception | null
  motifTexte: string | null
  recueLe: string
}

/** Demande expédiée que la pharmacie n'a pas encore réceptionnée. */
export type EnvoiEnTransitDto = {
  demandeId: number
  numero: string
  emplacementNom: string
  expedieeLe: string
  joursDepuisEnvoi: number
  nombreLignes: number
}

export const useEcarts = () =>
  useQuery({ queryKey: ['demandes', 'ecarts'] as const, queryFn: () => apiFetch<EcartDto[]>('/api/ecarts') })

export const useEnvoisEnTransit = () =>
  useQuery({ queryKey: ['demandes', 'en-transit'] as const, queryFn: () => apiFetch<EnvoiEnTransitDto[]>('/api/envois-en-transit') })

/** Règle un écart : la quantité manquante revient au stock central, ou sort comme perte (motif requis). */
export const traiterEcart = (ligneEnvoiId: number, req: { traitement: TraitementEcart; motif: string | null }) =>
  apiFetch<{ demandeId: number; statut: StatutDemande }>(`/api/ecarts/${ligneEnvoiId}/traiter`, { method: 'POST', json: req })

/** Produits de la pharmacie sous leur seuil, avec la quantité suggérée pour revenir au niveau voulu. */
export const chargerSuggestions = () => apiFetch<ProduitDemandableDto[]>('/api/demandes/suggestions')
