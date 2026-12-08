import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'

/** Rôles qui créent ou modifient des produits (comme le serveur). */
export const ROLES_ECRITURE_PRODUIT = ['PHARMACIEN', 'PREPARATEUR'] as const

export type CodeFabricantDto = { id: number; code: string; type: 'GTIN' | 'HIBC' | 'AUTRE' }

export type ProduitDto = {
  id: number
  code: string
  nom: string
  categorieId: number
  categorieNom: string
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  seuilMin: number
  prixAchat: number
  prixUsage: number
  actif: boolean
  codesFabricant: CodeFabricantDto[]
}

/** Résumé renvoyé par le décodage d'un code-barres et par les réceptions. */
export type ProduitResume = Pick<ProduitDto, 'id' | 'code' | 'nom' | 'uniteBase' | 'unitesParBoite' | 'prixAchat'>

export type ProduitReq = {
  code: string
  nom: string
  categorieId: number
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  seuilMin: number
  prixAchat: number
  prixUsage: number
  codesFabricant?: string[]
  actif?: boolean
}

export type ProduitsParams = { q?: string; categorieId?: number; actif?: boolean; page?: number; size?: number }

export const CLES_PRODUITS = {
  tous: ['produits'] as const,
  liste: (p: ProduitsParams) => ['produits', 'liste', p] as const,
  fiche: (id: number) => ['produits', 'fiche', id] as const,
}

function requete(p: ProduitsParams): string {
  const s = new URLSearchParams()
  if (p.q) s.set('q', p.q)
  if (p.categorieId != null) s.set('categorieId', String(p.categorieId))
  if (p.actif != null) s.set('actif', String(p.actif))
  s.set('page', String(p.page ?? 0))
  s.set('size', String(p.size ?? 20))
  return s.toString()
}

export const useProduits = (params: ProduitsParams) =>
  useQuery({
    queryKey: CLES_PRODUITS.liste(params),
    queryFn: () => apiFetch<PageResponse<ProduitDto>>(`/api/produits?${requete(params)}`),
    placeholderData: keepPreviousData,
  })

export const useProduit = (id: number) =>
  useQuery({ queryKey: CLES_PRODUITS.fiche(id), queryFn: () => apiFetch<ProduitDto>(`/api/produits/${id}`) })

export const codeSuivant = () => apiFetch<{ code: string }>('/api/produits/code-suivant').then((r) => r.code)
export const creerProduit = (req: ProduitReq) => apiFetch<ProduitDto>('/api/produits', { method: 'POST', json: req })
export const modifierProduit = (id: number, req: ProduitReq) =>
  apiFetch<ProduitDto>(`/api/produits/${id}`, { method: 'PUT', json: req })
export const ajouterCodeFabricant = (id: number, code: string) =>
  apiFetch<CodeFabricantDto>(`/api/produits/${id}/codes-fabricant`, { method: 'POST', json: { code } })
export const supprimerCodeFabricant = (id: number, codeId: number) =>
  apiFetch<void>(`/api/produits/${id}/codes-fabricant/${codeId}`, { method: 'DELETE' })
