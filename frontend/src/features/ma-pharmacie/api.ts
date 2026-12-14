import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'
import type { MouvementDto } from '../stock/api'

/** Un lot présent dans la pharmacie satellite de la personne connectée. */
export type LotEmplacementDto = {
  produitId: number
  produitCode: string
  produitNom: string
  uniteBase: string
  unitesParBoite: number
  lotId: number
  numeroLot: string
  datePeremption: string
  quantite: number
  formeDosage: string | null
  /** Lot bloqué par le pharmacien : il ne peut pas être remis. */
  bloque: boolean
}

export const CLES_MA_PHARMACIE = {
  tout: ['ma-pharmacie'] as const,
  stock: ['ma-pharmacie', 'stock'] as const,
  mouvements: (page: number) => ['ma-pharmacie', 'mouvements', page] as const,
}

export const useMonStock = () =>
  useQuery({ queryKey: CLES_MA_PHARMACIE.stock, queryFn: () => apiFetch<LotEmplacementDto[]>('/api/ma-pharmacie/stock') })

export const useMesMouvements = (page: number, size = 30) =>
  useQuery({
    queryKey: CLES_MA_PHARMACIE.mouvements(page),
    queryFn: () => apiFetch<PageResponse<MouvementDto>>(`/api/ma-pharmacie/mouvements?page=${page}&size=${size}`),
    placeholderData: keepPreviousData,
  })
