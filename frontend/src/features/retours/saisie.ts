import type { LotEmplacementDto } from '../ma-pharmacie/api'
import type { Decodage } from '../receptions/api'
import type { EtatRetour } from '../sorties/api'

/** Un lot rendu à la pharmacie centrale, tel que saisi ; quantite vaut NaN tant que la saisie est incorrecte. */
export type LigneRetourSaisie = { lotId: number; quantite: number; etat: EtatRetour; motif: string }

export type ErreurLigne = 'QUANTITE' | 'DEPASSE_STOCK' | 'MOTIF'

export type MotifCourant = 'perime' | 'peremptionProche' | 'surplus' | 'endommage' | 'rappel' | 'erreur'

/** Raison proposée d'office : un lot périmé ou bloqué part en entier, avec sa raison. */
export function motifSuggere(lot: LotEmplacementDto, aujourdhui: string): MotifCourant | null {
  if (lot.datePeremption < aujourdhui) return 'perime'
  if (lot.bloque) return 'rappel'
  return null
}

/**
 * Ajoute un lot (ou une unité s'il est déjà là). Un lot périmé ou bloqué est proposé en entier,
 * un autre lot à l'unité. Renvoie null si tout le stock du lot est déjà rendu.
 */
export function ajouterLot(
  lignes: LigneRetourSaisie[],
  lot: LotEmplacementDto,
  aujourdhui: string,
  libelleMotif: (m: MotifCourant) => string,
): LigneRetourSaisie[] | null {
  const existante = lignes.find((l) => l.lotId === lot.lotId)
  if (existante) {
    const actuelle = Number.isNaN(existante.quantite) ? 0 : existante.quantite
    if (actuelle + 1 > lot.quantite) return null
    return lignes.map((l) => (l.lotId === lot.lotId ? { ...l, quantite: actuelle + 1 } : l))
  }
  const motif = motifSuggere(lot, aujourdhui)
  return [
    ...lignes,
    { lotId: lot.lotId, quantite: motif ? lot.quantite : 1, etat: 'INTACT', motif: motif ? libelleMotif(motif) : '' },
  ]
}

export function erreurLigne(l: LigneRetourSaisie, enStock: number): ErreurLigne | null {
  if (!Number.isInteger(l.quantite) || l.quantite < 1) return 'QUANTITE'
  if (l.quantite > enStock) return 'DEPASSE_STOCK'
  if (!l.motif.trim()) return 'MOTIF'
  return null
}

export type ResultatScanRetour =
  | { ok: true; lot: LotEmplacementDto }
  | { ok: false; erreur: 'INCONNU' | 'PAS_EN_STOCK' | 'LOT_ABSENT'; nom?: string; numeroLot?: string }
  | { ok: false; erreur: 'PLUSIEURS_LOTS'; nom: string }

/**
 * Le lot de votre stock que désigne un code lu. Sans numéro de lot dans le code, le produit doit n'avoir
 * qu'un seul lot dans la pharmacie ; sinon on demande de choisir le lot dans la liste.
 */
export function lotDuCode(stock: LotEmplacementDto[], d: Decodage): ResultatScanRetour {
  if (!d.produit) return { ok: false, erreur: 'INCONNU' }
  const nom = d.produit.nom
  const lots = stock.filter((l) => l.produitId === d.produit!.id && l.quantite > 0)
  if (lots.length === 0) return { ok: false, erreur: 'PAS_EN_STOCK', nom }
  if (d.lotId !== null || d.numeroLot) {
    const lot = lots.find((l) => (d.lotId !== null ? l.lotId === d.lotId : l.numeroLot === d.numeroLot))
    return lot ? { ok: true, lot } : { ok: false, erreur: 'LOT_ABSENT', nom, numeroLot: d.numeroLot ?? undefined }
  }
  return lots.length === 1 ? { ok: true, lot: lots[0] } : { ok: false, erreur: 'PLUSIEURS_LOTS', nom }
}
