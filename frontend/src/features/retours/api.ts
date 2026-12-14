import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'
import { parametres, type EtatRetour } from '../sorties/api'
import type { MotifCourant } from './saisie'

export type StatutRetour = 'ENVOYE' | 'TRAITE'
export type DecisionRetour = 'ACCEPTE' | 'QUARANTAINE' | 'DETRUIT' | 'REFUSE'

export const DECISIONS: DecisionRetour[] = ['ACCEPTE', 'QUARANTAINE', 'DETRUIT', 'REFUSE']

/** Raisons les plus courantes d'un retour, proposées dans la liste du champ (le texte reste libre). */
export const MOTIFS_COURANTS: MotifCourant[] = ['perime', 'peremptionProche', 'surplus', 'endommage', 'rappel', 'erreur']

export type LigneRetourDto = {
  id: number
  produitId: number
  produitCode: string
  produitNom: string
  formeDosage: string | null
  uniteBase: string
  lotId: number
  lotNumero: string
  datePeremption: string
  perime: boolean
  bloque: boolean
  quantite: number
  valeur: number
  etat: EtatRetour
  motif: string
  decision: DecisionRetour | null
  decisionMotif: string | null
}

export type RetourDto = {
  id: number
  numero: string
  emplacementId: number
  pharmacie: string
  statut: StatutRetour
  note: string | null
  date: string
  creePar: string
  traiteLe: string | null
  traitePar: string | null
  lignes: LigneRetourDto[]
}

export type RetourResumeDto = {
  id: number
  numero: string
  emplacementId: number
  pharmacie: string
  statut: StatutRetour
  date: string
  creePar: string
  nombreLignes: number
  quantite: number
  valeur: number
  traiteLe: string | null
}

export type RetourReq = {
  note: string | null
  lignes: { lotId: number; quantite: number; etat: EtatRetour; motif: string }[]
}

export type TraitementReq = { lignes: { ligneId: number; decision: DecisionRetour; motif: string | null }[] }

export type FiltreRetours = { emplacementId?: number; statut?: StatutRetour; du?: string; au?: string; q?: string }

export const CLES_RETOURS = {
  tout: ['retours'] as const,
  liste: (f: FiltreRetours, page: number) => ['retours', 'liste', f, page] as const,
  detail: (id: number) => ['retours', 'detail', id] as const,
}

export const useRetours = (f: FiltreRetours, page: number, size = 20) =>
  useQuery({
    queryKey: CLES_RETOURS.liste(f, page),
    queryFn: () => apiFetch<PageResponse<RetourResumeDto>>(`/api/retours${parametres({ ...f, page, size })}`),
    placeholderData: keepPreviousData,
  })

export const useRetour = (id: number) =>
  useQuery({ queryKey: CLES_RETOURS.detail(id), queryFn: () => apiFetch<RetourDto>(`/api/retours/${id}`) })

export const creerRetour = (req: RetourReq) => apiFetch<RetourDto>('/api/retours', { method: 'POST', json: req })

export const traiterRetour = (id: number, req: TraitementReq) =>
  apiFetch<RetourDto>(`/api/retours/${id}/traitement`, { method: 'POST', json: req })

/** Une décision est possible si le produit peut aller là où elle l'envoie. */
export function decisionPossible(l: LigneRetourDto, d: DecisionRetour): boolean {
  return d !== 'ACCEPTE' || (l.etat === 'INTACT' && !l.perime && !l.bloque)
}

/** Décision proposée par défaut : accepter ce qui peut l'être, isoler le reste. */
export function decisionParDefaut(l: LigneRetourDto): DecisionRetour {
  if (decisionPossible(l, 'ACCEPTE')) return 'ACCEPTE'
  return l.perime || l.etat === 'ENDOMMAGE' ? 'DETRUIT' : 'QUARANTAINE'
}

export const motifObligatoire = (d: DecisionRetour) => d === 'REFUSE' || d === 'DETRUIT'
