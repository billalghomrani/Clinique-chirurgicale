import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch, type PageResponse } from '../../api/client'
import type { Ton } from '../../components/Badge'
import { parametres } from '../sorties/api'

export type LigneAuditDto = {
  id: number
  date: string
  utilisateur: string
  action: string
  entite: string
  entiteId: number | null
  reference: string | null
  details: string | null
}

export type ValeursAuditDto = {
  actions: string[]
  entites: string[]
  utilisateurs: { id: number; nom: string }[]
}

export type FiltreAudit = {
  entite?: string
  action?: string
  utilisateurId?: number
  q?: string
  du?: string
  au?: string
}

export const CLES_AUDIT = {
  tout: ['audit'] as const,
  liste: (f: FiltreAudit, page: number) => ['audit', 'liste', f, page] as const,
  valeurs: ['audit', 'valeurs'] as const,
}

export const useJournalAudit = (f: FiltreAudit, page: number, size = 50) =>
  useQuery({
    queryKey: CLES_AUDIT.liste(f, page),
    queryFn: () => apiFetch<PageResponse<LigneAuditDto>>(`/api/audit${parametres({ ...f, page, size })}`),
    placeholderData: keepPreviousData,
  })

export const useValeursAudit = () =>
  useQuery({ queryKey: CLES_AUDIT.valeurs, queryFn: () => apiFetch<ValeursAuditDto>('/api/audit/valeurs') })

/** Couleur d'une action d'après son verbe : ce qui retire ou refuse ressort, ce qui crée reste discret. */
export function tonAction(action: string): Ton {
  if (/^(REFUS|ANNULATION|SUPPRESSION|DESTRUCTION|BLOCAGE|RENVOI)_/.test(action)) return 'danger'
  if (/^(MODIFICATION|CHANGEMENT|CHOIX|TRAITEMENT|ISOLEMENT)_/.test(action)) return 'alerte'
  if (/^(VALIDATION|ENVOI|EXPEDITION|RECEPTION|CLOTURE|DEBLOCAGE|LIBERATION|SOUMISSION)_/.test(action)) return 'succes'
  if (/^CREATION_/.test(action)) return 'info'
  return 'neutre'
}

/** Écran où ouvrir l'objet d'une ligne du journal, quand il en a un. */
export function lienObjet(l: LigneAuditDto): string | null {
  if (l.entiteId == null) return null
  switch (l.entite) {
    case 'DEMANDE':
      return `/demandes-pharmacies/${l.entiteId}`
    case 'BON_DEMANDE':
      return `/achats/${l.entiteId}`
    case 'RECEPTION':
      return `/receptions/${l.entiteId}`
    case 'PRODUIT':
      return `/produits/${l.entiteId}`
    case 'FOURNISSEUR':
      return `/fournisseurs/${l.entiteId}`
    case 'SORTIE':
      return `/sorties-pharmacies/${l.entiteId}`
    case 'RETOUR':
      return `/retours-pharmacies/${l.entiteId}`
    case 'INVENTAIRE':
      return `/inventaires/${l.entiteId}`
    default:
      return null
  }
}
