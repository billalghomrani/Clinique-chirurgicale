import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../api/client'

export type FournisseurDto = {
  id: number
  nom: string
  telephone: string | null
  adresse: string | null
  registreCommerce: string | null
  notes: string | null
  actif: boolean
  /** Jours entre l'envoi d'un bon et la livraison, quand aucun historique ne permet de le calculer. */
  delaiHabituelJours: number | null
}

export type FournisseurReq = Omit<FournisseurDto, 'id' | 'actif'> & { actif?: boolean }

export const useFournisseurs = (q?: string) =>
  useQuery({
    queryKey: ['fournisseurs', q ?? ''],
    queryFn: () => apiFetch<FournisseurDto[]>(q ? `/api/fournisseurs?q=${encodeURIComponent(q)}` : '/api/fournisseurs'),
    placeholderData: keepPreviousData,
  })

export const creerFournisseur = (req: FournisseurReq) =>
  apiFetch<FournisseurDto>('/api/fournisseurs', { method: 'POST', json: req })
export const modifierFournisseur = (id: number, req: FournisseurReq) =>
  apiFetch<FournisseurDto>(`/api/fournisseurs/${id}`, { method: 'PUT', json: req })

export const useFournisseur = (id: number) =>
  useQuery({ queryKey: ['fournisseurs', id], queryFn: () => apiFetch<FournisseurDto>(`/api/fournisseurs/${id}`) })

/** Prix d'une boîte annoncé par le fournisseur, et dernier prix réellement payé à la réception. */
export type TarifDto = {
  produitId: number
  produitCode: string
  produitNom: string
  unitesParBoite: number
  prixBoite: number
  modifieLe: string
  dernierPrixReelBoite: number | null
  dernierPrixReelDate: string | null
}

export const CLE_TARIFS = (fournisseurId: number) => ['fournisseurs', fournisseurId, 'tarifs']

export const useTarifs = (fournisseurId: number) =>
  useQuery({
    queryKey: CLE_TARIFS(fournisseurId),
    queryFn: () => apiFetch<TarifDto[]>(`/api/fournisseurs/${fournisseurId}/tarifs`),
  })

export const enregistrerTarif = (fournisseurId: number, produitId: number, prixBoite: number) =>
  apiFetch<TarifDto>(`/api/fournisseurs/${fournisseurId}/tarifs/${produitId}`, { method: 'PUT', json: { prixBoite } })

export const supprimerTarif = (fournisseurId: number, produitId: number) =>
  apiFetch<void>(`/api/fournisseurs/${fournisseurId}/tarifs/${produitId}`, { method: 'DELETE' })
