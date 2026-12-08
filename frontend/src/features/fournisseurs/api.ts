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
