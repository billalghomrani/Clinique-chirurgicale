import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'

export type CategoriePersonnel = 'MEDECIN' | 'INFIRMIER' | 'SAGE_FEMME'
export type DemandeurType = CategoriePersonnel | 'PATIENT'
export type EtatRetour = 'INTACT' | 'OUVERT' | 'ENDOMMAGE'

export const CATEGORIES_PERSONNEL: CategoriePersonnel[] = ['MEDECIN', 'INFIRMIER', 'SAGE_FEMME']
export const TYPES_DEMANDEUR: DemandeurType[] = ['MEDECIN', 'INFIRMIER', 'SAGE_FEMME', 'PATIENT']
export const ETATS_RETOUR: EtatRetour[] = ['INTACT', 'OUVERT', 'ENDOMMAGE']

export type PersonnelDto = {
  id: number
  nom: string
  prenom: string | null
  nomComplet: string
  categorie: CategoriePersonnel
  serviceId: number | null
  serviceNom: string | null
  numeroPraticien: string | null
  actif: boolean
}

export type PersonnelReq = {
  nom: string
  prenom: string | null
  categorie: CategoriePersonnel
  serviceId: number | null
  numeroPraticien: string | null
  actif: boolean
}

export type LotSortieDto = {
  id: number
  lotId: number
  numeroLot: string
  datePeremption: string
  quantite: number
  quantiteRetournee: number
}

export type LigneSortieDto = {
  id: number
  produitId: number
  produitCode: string
  produitNom: string
  formeDosage: string | null
  uniteBase: string
  quantiteDemandee: number
  quantiteRemise: number
  lots: LotSortieDto[]
}

export type RetourServiceDto = {
  id: number
  lotSortieId: number
  produitNom: string
  numeroLot: string
  quantite: number
  etat: EtatRetour
  motif: string
  renduPar: string
  recuPar: string
  date: string
}

export type SortieDto = {
  id: number
  numero: string
  date: string
  emplacementId: number
  pharmacie: string
  demandeurType: DemandeurType
  personnelId: number | null
  demandeurNom: string
  patientNom: string | null
  numeroDossier: string | null
  serviceId: number | null
  service: string | null
  motif: string | null
  note: string | null
  creePar: string
  lignes: LigneSortieDto[]
  retours: RetourServiceDto[]
}

export type SortieResumeDto = {
  id: number
  numero: string
  date: string
  emplacementId: number
  pharmacie: string
  demandeurType: DemandeurType
  demandeurNom: string
  patientNom: string | null
  numeroDossier: string | null
  service: string | null
  nombreProduits: number
  quantiteRemise: number
  quantiteRetournee: number
  incomplete: boolean
  creePar: string
}

export type TotalDemandeurDto = {
  demandeurType: DemandeurType
  demandeurNom: string
  personnelId: number | null
  nombreSorties: number
  quantiteNette: number
  valeurNette: number
}

export type SortieReq = {
  demandeurType: DemandeurType
  personnelId: number | null
  patientNom: string | null
  numeroDossier: string | null
  serviceId: number | null
  motif: string | null
  note: string | null
  lignes: { produitId: number; quantiteDemandee: number; lots: { lotId: number; quantite: number }[] }[]
}

export type RetourServiceReq = {
  renduPar: string
  lignes: { lotSortieId: number; quantite: number; etat: EtatRetour; motif: string }[]
}

export type FiltreSorties = {
  emplacementId?: number
  demandeurType?: DemandeurType
  personnelId?: number
  produitId?: number
  du?: string
  au?: string
  q?: string
}

/** Paramètres d'URL sans les valeurs vides. */
export function parametres(p: Record<string, string | number | boolean | undefined | null>): string {
  const u = new URLSearchParams()
  Object.entries(p).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') u.set(k, String(v))
  })
  const s = u.toString()
  return s ? `?${s}` : ''
}

export const CLES_SORTIES = {
  tout: ['sorties'] as const,
  liste: (f: FiltreSorties, page: number) => ['sorties', 'liste', f, page] as const,
  totaux: (f: FiltreSorties) => ['sorties', 'totaux', f] as const,
  detail: (id: number) => ['sorties', 'detail', id] as const,
  personnel: ['personnel'] as const,
}

export const useSorties = (f: FiltreSorties, page: number, size = 20) =>
  useQuery({
    queryKey: CLES_SORTIES.liste(f, page),
    queryFn: () => apiFetch<PageResponse<SortieResumeDto>>(`/api/sorties${parametres({ ...f, page, size })}`),
    placeholderData: keepPreviousData,
  })

export const useTotauxSorties = (f: FiltreSorties, actif = true) =>
  useQuery({
    queryKey: CLES_SORTIES.totaux(f),
    queryFn: () => apiFetch<TotalDemandeurDto[]>(`/api/sorties/totaux${parametres({ ...f })}`),
    enabled: actif,
  })

export const useServicesSortie = () =>
  useQuery({
    queryKey: ['sorties', 'services'] as const,
    queryFn: () => apiFetch<{ id: number; nom: string }[]>('/api/sorties/services'),
    staleTime: 5 * 60_000,
  })

export const useSortie = (id: number) =>
  useQuery({ queryKey: CLES_SORTIES.detail(id), queryFn: () => apiFetch<SortieDto>(`/api/sorties/${id}`) })

export const usePersonnel = (p: { q?: string; categorie?: CategoriePersonnel; actifsSeulement?: boolean } = {}) =>
  useQuery({
    queryKey: [...CLES_SORTIES.personnel, p],
    queryFn: () => apiFetch<PersonnelDto[]>(`/api/personnel${parametres(p)}`),
    placeholderData: keepPreviousData,
  })

export const creerSortie = (req: SortieReq) => apiFetch<SortieDto>('/api/sorties', { method: 'POST', json: req })

export const retournerSortie = (id: number, req: RetourServiceReq) =>
  apiFetch<SortieDto>(`/api/sorties/${id}/retours`, { method: 'POST', json: req })

export const creerPersonnel = (req: PersonnelReq) =>
  apiFetch<PersonnelDto>('/api/personnel', { method: 'POST', json: req })

export const modifierPersonnel = (id: number, req: PersonnelReq) =>
  apiFetch<PersonnelDto>(`/api/personnel/${id}`, { method: 'PUT', json: req })
