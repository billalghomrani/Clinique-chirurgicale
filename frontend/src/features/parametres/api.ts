import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../api/client'
import type { Role } from '../../auth/AuthContext'

export type UniteDto = { id: number; nom: string; actif: boolean; emplacementId: number }
export type ServiceDto = { id: number; nom: string; actif: boolean; unites: UniteDto[] }
export type EmplacementDto = { id: number; type: 'CENTRAL' | 'TRANSIT' | 'SATELLITE' | 'QUARANTAINE'; nom: string; actif: boolean }
export type CategorieDto = { id: number; nom: string; actif: boolean }
export type UtilisateurDto = {
  id: number
  username: string
  nomComplet: string
  role: Role
  actif: boolean
  /** Pharmacie satellite rattachée (rôle SATELLITE uniquement). */
  emplacementId: number | null
  emplacementNom: string | null
}

export type NomActif = { nom: string; actif: boolean }
export type CreerUtilisateurReq = {
  username: string
  nomComplet: string
  role: Role
  motDePasse: string
  emplacementId: number | null
}
export type ModifierUtilisateurReq = { nomComplet: string; role: Role; actif: boolean; emplacementId: number | null }

export const CLES = {
  services: ['services'] as const,
  emplacements: ['emplacements'] as const,
  categories: ['categories'] as const,
  utilisateurs: ['utilisateurs'] as const,
}

export const useServices = () => useQuery({ queryKey: CLES.services, queryFn: () => apiFetch<ServiceDto[]>('/api/services') })
/** {@code enabled} à faux pour une pharmacie satellite, qui n'a pas accès à la liste des emplacements. */
export const useEmplacements = (enabled = true) =>
  useQuery({ queryKey: CLES.emplacements, queryFn: () => apiFetch<EmplacementDto[]>('/api/emplacements'), enabled })
export const useCategories = () =>
  useQuery({ queryKey: CLES.categories, queryFn: () => apiFetch<CategorieDto[]>('/api/categories') })
export const useUtilisateurs = () =>
  useQuery({ queryKey: CLES.utilisateurs, queryFn: () => apiFetch<UtilisateurDto[]>('/api/utilisateurs') })

export const creerService = (nom: string) => apiFetch<ServiceDto>('/api/services', { method: 'POST', json: { nom } })
export const modifierService = (id: number, req: NomActif) =>
  apiFetch<ServiceDto>(`/api/services/${id}`, { method: 'PUT', json: req })
export const creerUnite = (serviceId: number, nom: string) =>
  apiFetch<UniteDto>(`/api/services/${serviceId}/unites`, { method: 'POST', json: { nom } })
export const modifierUnite = (id: number, req: NomActif) =>
  apiFetch<UniteDto>(`/api/unites/${id}`, { method: 'PUT', json: req })

export const creerCategorie = (nom: string) =>
  apiFetch<CategorieDto>('/api/categories', { method: 'POST', json: { nom } })
export const modifierCategorie = (id: number, req: NomActif) =>
  apiFetch<CategorieDto>(`/api/categories/${id}`, { method: 'PUT', json: req })

export const creerUtilisateur = (req: CreerUtilisateurReq) =>
  apiFetch<UtilisateurDto>('/api/utilisateurs', { method: 'POST', json: req })
export const modifierUtilisateur = (id: number, req: ModifierUtilisateurReq) =>
  apiFetch<UtilisateurDto>(`/api/utilisateurs/${id}`, { method: 'PUT', json: req })
export const changerMotDePasse = (id: number, motDePasse: string) =>
  apiFetch<void>(`/api/utilisateurs/${id}/mot-de-passe`, { method: 'PUT', json: { motDePasse } })
