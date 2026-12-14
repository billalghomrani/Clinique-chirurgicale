import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'
import { parametres } from '../sorties/api'

export type StatutInventaire = 'EN_COURS' | 'SOUMIS' | 'VALIDE' | 'ANNULE'

export type LigneInventaireDto = {
  id: number
  produitId: number
  produitCode: string
  produitNom: string
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  lotId: number
  lotNumero: string
  datePeremption: string
  perime: boolean
  bloque: boolean
  /** Null pendant un comptage à l'aveugle. */
  quantiteTheorique: number | null
  quantiteComptee: number | null
  ecart: number | null
  valeurEcart: number | null
  motifEcart: string | null
  comptePar: string | null
  compteLe: string | null
  stockActuel: number | null
  quantiteAvant: number | null
  quantiteApres: number | null
}

export type ResumeInventaire = {
  lignes: number
  comptees: number
  ecarts: number | null
  manquants: number | null
  excedents: number | null
  valeurManquants: number | null
  valeurExcedents: number | null
}

export type InventaireDto = {
  id: number
  numero: string
  emplacementId: number
  emplacement: string
  emplacementType: 'CENTRAL' | 'SATELLITE'
  statut: StatutInventaire
  categorieId: number | null
  categorie: string | null
  aveugle: boolean
  quantitesMasquees: boolean
  note: string | null
  creePar: string
  creeLe: string
  soumisPar: string | null
  soumisLe: string | null
  validePar: string | null
  valideLe: string | null
  annulePar: string | null
  annuleLe: string | null
  motifAnnulation: string | null
  motifRenvoi: string | null
  resume: ResumeInventaire
  lignes: LigneInventaireDto[]
}

export type InventaireResumeDto = {
  id: number
  numero: string
  emplacementId: number
  emplacement: string
  statut: StatutInventaire
  categorie: string | null
  aveugle: boolean
  creeLe: string
  creePar: string
  lignes: number
  comptees: number
  ecarts: number | null
  valeurEcart: number | null
  valideLe: string | null
  motifRenvoi: string | null
}

export type LotTrouveDto = {
  lotId: number
  produitId: number
  produitCode: string
  produitNom: string
  lotNumero: string
  datePeremption: string
  dansInventaire: boolean
}

export type FiltreInventaires = { emplacementId?: number; statut?: StatutInventaire }

export const CLES_INVENTAIRES = {
  tout: ['inventaires'] as const,
  liste: (f: FiltreInventaires, page: number) => ['inventaires', 'liste', f, page] as const,
  detail: (id: number) => ['inventaires', 'detail', id] as const,
}

export const useInventaires = (f: FiltreInventaires, page: number, size = 20) =>
  useQuery({
    queryKey: CLES_INVENTAIRES.liste(f, page),
    queryFn: () => apiFetch<PageResponse<InventaireResumeDto>>(`/api/inventaires${parametres({ ...f, page, size })}`),
    placeholderData: keepPreviousData,
  })

export const useInventaire = (id: number) =>
  useQuery({ queryKey: CLES_INVENTAIRES.detail(id), queryFn: () => apiFetch<InventaireDto>(`/api/inventaires/${id}`) })

export const creerInventaire = (req: { categorieId: number | null; aveugle: boolean; note: string | null }) =>
  apiFetch<InventaireDto>('/api/inventaires', { method: 'POST', json: req })

export const compterLigne = (id: number, ligneId: number, req: { quantiteComptee: number | null; motifEcart: string | null }) =>
  apiFetch<LigneInventaireDto>(`/api/inventaires/${id}/lignes/${ligneId}`, { method: 'PUT', json: req })

export const ajouterComptage = (id: number, lotId: number, quantite: number) =>
  apiFetch<LigneInventaireDto>(`/api/inventaires/${id}/comptages`, { method: 'POST', json: { lotId, quantite } })

export const rechercherLots = (id: number, q: string) =>
  apiFetch<LotTrouveDto[]>(`/api/inventaires/${id}/lots${parametres({ q })}`)

const action = (id: number, chemin: string, motif?: string) =>
  apiFetch<InventaireDto>(`/api/inventaires/${id}/${chemin}`, { method: 'POST', json: motif === undefined ? undefined : { motif } })

export const nonComptesAZero = (id: number) => action(id, 'non-comptes-a-zero')
export const soumettreInventaire = (id: number) => action(id, 'soumission')
export const validerInventaire = (id: number) => action(id, 'validation')
export const renvoyerInventaire = (id: number, motif: string) => action(id, 'renvoi', motif)
export const annulerInventaire = (id: number, motif: string) => action(id, 'annulation', motif)

export const TON_STATUT: Record<StatutInventaire, 'info' | 'alerte' | 'succes' | 'neutre'> = {
  EN_COURS: 'info',
  SOUMIS: 'alerte',
  VALIDE: 'succes',
  ANNULE: 'neutre',
}
