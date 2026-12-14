import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'
import { parametres } from '../sorties/api'

export type TypeOperation = 'ISOLEMENT' | 'LIBERATION' | 'DESTRUCTION'

export type LotQuarantaineDto = {
  lotId: number
  produitId: number
  produitCode: string
  produitNom: string
  formeDosage: string | null
  uniteBase: string
  lotNumero: string
  datePeremption: string
  perime: boolean
  bloque: boolean
  quantite: number
  valeur: number
  depuis: string | null
  motif: string | null
}

export type OperationDto = {
  id: number
  type: TypeOperation
  date: string
  lotId: number
  produitNom: string
  lotNumero: string
  quantite: number
  motif: string
  retourId: number | null
  retourNumero: string | null
  utilisateur: string
}

export type LotBloqueDto = {
  lotId: number
  produitId: number
  produitCode: string
  produitNom: string
  formeDosage: string | null
  uniteBase: string
  lotNumero: string
  datePeremption: string
  perime: boolean
  motif: string | null
  bloquePar: string | null
  bloqueLe: string | null
  quantiteCentrale: number
  quantiteSatellites: number
  quantiteTransit: number
  quantiteQuarantaine: number
}

export type OperationReq = { lotId: number; quantite: number; motif: string }

export const CLES_QUARANTAINE = {
  tout: ['quarantaine'] as const,
  lots: ['quarantaine', 'lots'] as const,
  bloques: ['quarantaine', 'bloques'] as const,
  operations: (lotId: number | undefined, type: TypeOperation | undefined, page: number) =>
    ['quarantaine', 'operations', lotId, type, page] as const,
}

export const useLotsQuarantaine = () =>
  useQuery({ queryKey: CLES_QUARANTAINE.lots, queryFn: () => apiFetch<LotQuarantaineDto[]>('/api/quarantaine') })

export const useLotsBloques = () =>
  useQuery({ queryKey: CLES_QUARANTAINE.bloques, queryFn: () => apiFetch<LotBloqueDto[]>('/api/lots/bloques') })

export const useOperations = (lotId: number | undefined, type: TypeOperation | undefined, page: number, size = 20) =>
  useQuery({
    queryKey: CLES_QUARANTAINE.operations(lotId, type, page),
    queryFn: () =>
      apiFetch<PageResponse<OperationDto>>(`/api/quarantaine/operations${parametres({ lotId, type, page, size })}`),
    placeholderData: keepPreviousData,
  })

const CHEMINS: Record<TypeOperation, string> = {
  ISOLEMENT: 'isolements',
  LIBERATION: 'liberations',
  DESTRUCTION: 'destructions',
}

export const operer = (type: TypeOperation, req: OperationReq) =>
  apiFetch<void>(`/api/quarantaine/${CHEMINS[type]}`, { method: 'POST', json: req })

export const bloquerLot = (lotId: number, motif: string, isolerStockCentral: boolean) =>
  apiFetch<void>(`/api/lots/${lotId}/blocage`, { method: 'POST', json: { motif, isolerStockCentral } })

export const debloquerLot = (lotId: number) => apiFetch<void>(`/api/lots/${lotId}/deblocage`, { method: 'POST' })
