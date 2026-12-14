import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../api/client'
import type { Ton } from '../../components/Badge'
import { parametres } from '../sorties/api'

export type Bloc =
  | 'INDICATEURS'
  | 'ALERTES'
  | 'VALEUR_PHARMACIES'
  | 'EVOLUTION'
  | 'CONSOMMATION_PHARMACIES'
  | 'TOP_PRODUITS'
  | 'RUPTURES'
  | 'PEREMPTIONS'
  | 'NON_SERVIS'
  | 'DEMANDES'

export type TypeAlerte =
  | 'RUPTURE'
  | 'STOCK_FAIBLE'
  | 'PERIME'
  | 'PEREMPTION_PROCHE'
  | 'NOUVELLE_DEMANDE'
  | 'TRANSFERT_NON_RECEPTIONNE'
  | 'ECART_INVENTAIRE'
  | 'STOCK_BLOQUE'

export const TYPES_ALERTE: TypeAlerte[] = [
  'RUPTURE',
  'PERIME',
  'STOCK_FAIBLE',
  'PEREMPTION_PROCHE',
  'NOUVELLE_DEMANDE',
  'TRANSFERT_NON_RECEPTIONNE',
  'ECART_INVENTAIRE',
  'STOCK_BLOQUE',
]

/** Montants au format décimal du serveur (nombre ou chaîne). */
type Montant = number | string

export type IndicateursDto = {
  valeurStock: Montant
  valeurCentrale: Montant
  valeurSatellites: Montant
  valeurTransit: Montant
  valeurQuarantaine: Montant
  valeurPerimee: Montant
  valeurBloquee: Montant
  produitsEnStock: number
  ruptures: number
  stocksFaibles: number
  lotsPeremptionProche: number
  valeurPeremptionProche: Montant
  lotsPerimes: number
  demandesEnAttente: number
  demandesAPreparer: number
  transfertsEnCours: number
  sorties: number
  quantiteSortie: number
  valeurSortie: Montant
  valeurSortiePrecedente: Montant
  valeurReceptions: Montant
  valeurEnvois: Montant
  quantiteDemandee: number
  quantiteAccordee: number
  tauxService: number | null
}

export type ValeurPharmacieDto = {
  emplacementId: number
  nom: string
  type: string
  disponible: Montant
  perimee: Montant
  bloquee: Montant
  lots: number
  ruptures: number
  faibles: number
}

export type ConsommationPharmacieDto = { emplacementId: number; nom: string; sorties: number; quantite: number; valeur: Montant }
export type TopProduitDto = { produitId: number; code: string; nom: string; uniteBase: string; quantite: number; valeur: Montant }
export type PointEvolutionDto = { date: string; sorties: Montant; receptions: Montant; envois: Montant }

export type RuptureDto = {
  produitId: number
  produitCode: string
  produitNom: string
  uniteBase: string
  emplacementId: number
  emplacement: string
  emplacementType: string
  disponible: number
  seuilMin: number
  seuilMax: number | null
  consommation30j: number
  quantiteSuggeree: number
}

export type PeremptionDto = {
  lotId: number
  lotNumero: string
  datePeremption: string
  jours: number
  produitId: number
  produitCode: string
  produitNom: string
  uniteBase: string
  emplacementId: number
  emplacement: string
  quantite: number
  valeur: Montant
}

export type NonServiDto = {
  produitId: number
  produitCode: string
  produitNom: string
  uniteBase: string
  demandes: number
  quantiteDemandee: number
  quantiteAccordee: number
  quantiteNonServie: number
  motifPrincipal: string | null
}

export type DemandeEnCoursDto = {
  id: number
  numero: string
  emplacementId: number
  emplacement: string
  statut: string
  urgent: boolean
  date: string
  lignes: number
}

export type TableauDto = {
  du: string
  au: string
  emplacementId: number | null
  granularite: 'JOUR' | 'SEMAINE' | 'MOIS'
  indicateurs: IndicateursDto
  alertes: Partial<Record<TypeAlerte, number>>
  valeurParPharmacie: ValeurPharmacieDto[]
  consommationParPharmacie: ConsommationPharmacieDto[]
  topProduits: TopProduitDto[]
  evolution: PointEvolutionDto[]
  ruptures: RuptureDto[]
  peremptions: PeremptionDto[]
  nonServis: NonServiDto[]
  demandes: DemandeEnCoursDto[]
}

export type DispositionDto = { blocs: Bloc[]; disponibles: Bloc[]; parDefaut: boolean }

export type FiltreTableau = { du: string; au: string; emplacementId?: number }

export const CLES_TABLEAU = {
  tout: ['tableau-de-bord'] as const,
  donnees: (f: FiltreTableau) => ['tableau-de-bord', 'donnees', f] as const,
  disposition: ['tableau-de-bord', 'disposition'] as const,
}

export const useTableau = (f: FiltreTableau) =>
  useQuery({
    queryKey: CLES_TABLEAU.donnees(f),
    queryFn: () => apiFetch<TableauDto>(`/api/tableau-de-bord${parametres(f)}`),
    placeholderData: keepPreviousData,
    refetchInterval: 120_000,
  })

export const useDisposition = () =>
  useQuery({ queryKey: CLES_TABLEAU.disposition, queryFn: () => apiFetch<DispositionDto>('/api/tableau-de-bord/disposition') })

export const enregistrerDisposition = (blocs: Bloc[]) =>
  apiFetch<DispositionDto>('/api/tableau-de-bord/disposition', { method: 'PUT', json: { blocs } })

export const reinitialiserDisposition = () =>
  apiFetch<DispositionDto>('/api/tableau-de-bord/disposition', { method: 'DELETE' })

export const nombre = (m: Montant | null | undefined) => (m == null ? 0 : typeof m === 'string' ? Number(m) : m)

export const TON_ALERTE: Record<TypeAlerte, Ton> = {
  RUPTURE: 'danger',
  PERIME: 'danger',
  STOCK_FAIBLE: 'alerte',
  PEREMPTION_PROCHE: 'alerte',
  NOUVELLE_DEMANDE: 'info',
  TRANSFERT_NON_RECEPTIONNE: 'alerte',
  ECART_INVENTAIRE: 'alerte',
  STOCK_BLOQUE: 'neutre',
}
