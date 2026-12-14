import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'

export type StockProduitDto = {
  produitId: number
  code: string
  nom: string
  uniteBase: string
  quantiteCentrale: number
  /** Expédié par la centrale, pas encore réceptionné par la pharmacie destinataire. */
  quantiteTransit: number
  quantiteTotale: number
  valeurCentrale: number
  prochainePeremption: string | null
  seuilMin: number
  sousSeuil: boolean
}

export type StockLotDto = {
  lotId: number
  numeroLot: string
  datePeremption: string
  emplacementId: number
  emplacementNom: string
  emplacementType: 'CENTRAL' | 'TRANSIT' | 'SATELLITE' | 'QUARANTAINE'
  quantite: number
  prixAchatUnitaire: number
  /** Lot bloqué (rappel, doute qualité) : ni envoyé ni remis. */
  bloque: boolean
  motifBlocage: string | null
}

export type MouvementType =
  | 'STOCK_INITIAL'
  | 'RECEPTION'
  | 'ENVOI'
  | 'RETOUR_SERVICE'
  | 'RETOUR_FOURNISSEUR'
  | 'AJUSTEMENT_INVENTAIRE'
  | 'DESTRUCTION'
  | 'RECEPTION_ENVOI'
  | 'RETOUR_TRANSIT'
  | 'PERTE_TRANSIT'
  | 'SORTIE'
  | 'RETOUR_PHARMACIE'
  | 'RETOUR_ACCEPTE'
  | 'RETOUR_REFUSE'
  | 'ISOLEMENT'
  | 'LIBERATION'

export type MouvementDto = {
  id: number
  date: string
  type: MouvementType
  produitId: number
  produitCode: string
  produitNom: string
  lotId: number
  numeroLot: string
  quantite: number
  sourceNom: string | null
  destinationNom: string | null
  utilisateur: string
  documentType: string | null
  documentId: number | null
}

export type StockParams = { q?: string; categorieId?: number; sousSeuil?: boolean; page?: number; size?: number }
export type MouvementsParams = { produitId?: number; lotId?: number; page?: number; size?: number }

function requete(p: Record<string, string | number | boolean | undefined>): string {
  const s = new URLSearchParams()
  for (const [cle, valeur] of Object.entries(p)) if (valeur !== undefined && valeur !== '') s.set(cle, String(valeur))
  return s.toString()
}

export const useStock = (p: StockParams) =>
  useQuery({
    queryKey: ['stock', 'situation', p],
    queryFn: () => apiFetch<PageResponse<StockProduitDto>>(`/api/stock?${requete({ ...p, page: p.page ?? 0, size: p.size ?? 20 })}`),
    placeholderData: keepPreviousData,
  })

export const useStockProduit = (produitId: number) =>
  useQuery({
    queryKey: ['stock', 'produit', produitId],
    queryFn: () => apiFetch<StockLotDto[]>(`/api/stock/produits/${produitId}`),
  })

export const useMouvements = (p: MouvementsParams) =>
  useQuery({
    queryKey: ['mouvements', p],
    queryFn: () => apiFetch<PageResponse<MouvementDto>>(`/api/mouvements?${requete({ ...p, page: p.page ?? 0, size: p.size ?? 20 })}`),
    placeholderData: keepPreviousData,
  })
