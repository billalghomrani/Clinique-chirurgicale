import type { LigneEnvoiDto } from '../features/demandes/api'

/** Lot envoyé à une pharmacie : 250 pièces de seringues, boîtes de 100. */
export const envoi = (e: Partial<LigneEnvoiDto> = {}): LigneEnvoiDto => ({
  id: 21,
  ligneDemandeId: 11,
  produitId: 3,
  produitNom: 'Seringue 5 ml',
  uniteBase: 'pièce',
  unitesParBoite: 100,
  lotId: 42,
  numeroLot: 'SR2201',
  datePeremption: '2028-03-31',
  codeLot: 'L00000042',
  quantiteEnvoyee: 250,
  quantiteRecue: null,
  motif: null,
  motifTexte: null,
  traitement: null,
  traitementMotif: null,
  traitePar: null,
  traiteLe: null,
  ...e,
})
