import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'
import { parametres } from '../sorties/api'
import type { TypeAlerte } from '../tableau-de-bord/api'

export type Gravite = 'CRITIQUE' | 'ATTENTION' | 'INFO'

export type AlerteDto = {
  type: TypeAlerte
  gravite: Gravite
  emplacementId: number | null
  emplacement: string | null
  produitId: number | null
  produitCode: string | null
  produitNom: string | null
  uniteBase: string | null
  lotId: number | null
  lotNumero: string | null
  datePeremption: string | null
  quantite: number | null
  seuil: number | null
  quantiteSuggeree: number | null
  jours: number | null
  documentType: string | null
  documentId: number | null
  reference: string | null
  date: string | null
}

export type AlertesDto = { compteurs: Partial<Record<TypeAlerte, number>>; total: number; critiques: number; alertes: AlerteDto[] }

export type FiltreAlertes = { emplacementId?: number; type?: TypeAlerte }

export const useAlertes = (f: FiltreAlertes) =>
  useQuery({
    queryKey: ['alertes', f],
    queryFn: () => apiFetch<AlertesDto>(`/api/alertes${parametres(f)}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })

/** Délais en jours qui déclenchent les alertes, réglés par l'administrateur. */
export type ParametresAlerteDto = { peremptionJours: number; transfertJours: number; ecartInventaireJours: number; couvertureJours: number }

export const CLE_PARAMETRES_ALERTE = ['parametres', 'alertes'] as const

export const useParametresAlerte = () =>
  useQuery({ queryKey: CLE_PARAMETRES_ALERTE, queryFn: () => apiFetch<ParametresAlerteDto>('/api/parametres/alertes') })

export const modifierParametresAlerte = (p: ParametresAlerteDto) =>
  apiFetch<ParametresAlerteDto>('/api/parametres/alertes', { method: 'PUT', json: p })

export type EtatSeuil = 'RUPTURE' | 'FAIBLE' | 'OK' | 'SANS_SEUIL'

export type SeuilDto = {
  produitId: number
  produitCode: string
  produitNom: string
  categorie: string | null
  uniteBase: string
  unitesParBoite: number
  emplacementId: number
  seuilMin: number
  seuilMax: number | null
  personnalise: boolean
  seuilProduit: number
  disponible: number
  consommation30j: number
  quantiteSuggeree: number
  etat: EtatSeuil
}

export type FiltreSeuils = { emplacementId?: number; q?: string; categorieId?: number; etat?: EtatSeuil }

export const CLES_SEUILS = {
  tout: ['seuils'] as const,
  liste: (f: FiltreSeuils, page: number) => ['seuils', f, page] as const,
}

export const useSeuils = (f: FiltreSeuils, page: number, size = 50) =>
  useQuery({
    queryKey: CLES_SEUILS.liste(f, page),
    queryFn: () => apiFetch<PageResponse<SeuilDto>>(`/api/seuils${parametres({ ...f, page, size })}`),
    placeholderData: keepPreviousData,
  })

export const modifierSeuil = (emplacementId: number, produitId: number, req: { seuilMin: number; seuilMax: number | null }) =>
  apiFetch<SeuilDto>(`/api/seuils/${emplacementId}/${produitId}`, { method: 'PUT', json: req })

export const retablirSeuil = (emplacementId: number, produitId: number) =>
  apiFetch<SeuilDto>(`/api/seuils/${emplacementId}/${produitId}`, { method: 'DELETE' })

export type CelluleMatrice = { emplacementId: number; disponible: number; perime: number; bloque: number; seuilMin: number; etat: EtatSeuil }
export type LigneMatrice = {
  produitId: number
  code: string
  nom: string
  uniteBase: string
  disponibleTotal: number
  reserve: number
  transit: number
  quarantaine: number
  cellules: CelluleMatrice[]
}
export type MatriceDto = {
  emplacements: { id: number; nom: string; type: string }[]
  lignes: LigneMatrice[]
  total: number
  page: number
  size: number
}

export type FiltreMatrice = { q?: string; categorieId?: number; alerte?: boolean }

export const useMatrice = (f: FiltreMatrice, page: number, size = 25) =>
  useQuery({
    queryKey: ['stock', 'matrice', f, page],
    queryFn: () => apiFetch<MatriceDto>(`/api/stock/matrice${parametres({ ...f, alerte: f.alerte || undefined, page, size })}`),
    placeholderData: keepPreviousData,
  })
