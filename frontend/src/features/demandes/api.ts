import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'

/** Nombres affichés en pastille dans le menu, selon le rôle de la personne connectée. */
export type CompteursDto = { aTraiter: number; aReceptionner: number; ecarts: number }

/** Toute mutation d'une demande invalide CLES_DEMANDES.tout, ce qui rafraîchit aussi les compteurs. */
export const CLES_DEMANDES = {
  tout: ['demandes'] as const,
  compteurs: ['demandes', 'compteurs'] as const,
}

export function useCompteurs() {
  const { me } = useAuth()
  return useQuery({
    queryKey: CLES_DEMANDES.compteurs,
    queryFn: () => apiFetch<CompteursDto>('/api/demandes/compteurs'),
    refetchInterval: 60_000,
    enabled: me !== null,
  })
}
