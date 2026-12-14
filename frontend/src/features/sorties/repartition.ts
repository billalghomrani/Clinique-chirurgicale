import type { LotEmplacementDto } from '../ma-pharmacie/api'
import type { Decodage } from '../receptions/api'

/**
 * Une ligne de la sortie en saisie. {@code demandee} vaut NaN tant que le champ est vide ou incorrect ;
 * {@code remise} vaut null tant que la personne ne l'a pas changée : on remet alors tout ce qui est
 * demandé, dans la limite du stock. {@code imposes} : unités prises sur un lot précis (lot scanné).
 */
export type LigneSortieSaisie = {
  produitId: number
  code: string
  nom: string
  formeDosage: string | null
  uniteBase: string
  unitesParBoite: number
  demandee: number
  remise: number | null
  imposes: Record<number, number>
}

export type LotReparti = { lotId: number; numeroLot: string; datePeremption: string; quantite: number }

export const QUANTITE_MAX = 1_000_000

const estPerime = (l: LotEmplacementDto, aujourdhui: string) => l.datePeremption < aujourdhui

/** Lots du produit qui peuvent être remis : en stock, ni périmés ni bloqués, le plus proche de la péremption d'abord. */
export function lotsUtilisables(stock: LotEmplacementDto[], produitId: number, aujourdhui: string): LotEmplacementDto[] {
  return stock
    .filter((l) => l.produitId === produitId && l.quantite > 0 && !l.bloque && !estPerime(l, aujourdhui))
    .sort((a, b) => a.datePeremption.localeCompare(b.datePeremption) || a.lotId - b.lotId)
}

export const disponible = (stock: LotEmplacementDto[], produitId: number, aujourdhui: string) =>
  lotsUtilisables(stock, produitId, aujourdhui).reduce((s, l) => s + l.quantite, 0)

/** Unités en stock mais inutilisables (périmées ou bloquées), pour l'expliquer à l'écran. */
export function inutilisable(stock: LotEmplacementDto[], produitId: number, aujourdhui: string) {
  let perime = 0
  let bloque = 0
  stock
    .filter((l) => l.produitId === produitId && l.quantite > 0)
    .forEach((l) => {
      if (estPerime(l, aujourdhui)) perime += l.quantite
      else if (l.bloque) bloque += l.quantite
    })
  return { perime, bloque }
}

export const demandeeValide = (l: LigneSortieSaisie) =>
  Number.isInteger(l.demandee) && l.demandee >= 1 && l.demandee <= QUANTITE_MAX

/** Quantité qui sera remise (0 si la quantité demandée est incorrecte). */
export function aRemettre(l: LigneSortieSaisie, dispo: number): number {
  if (!demandeeValide(l)) return 0
  return l.remise ?? Math.min(l.demandee, dispo)
}

/** Raison pour laquelle la quantité remise est refusée, ou null. */
export function erreurRemise(l: LigneSortieSaisie, dispo: number): 'INVALIDE' | 'DEPASSE_DEMANDE' | 'DEPASSE_STOCK' | null {
  if (!demandeeValide(l)) return null
  const r = aRemettre(l, dispo)
  if (!Number.isInteger(r) || r < 0) return 'INVALIDE'
  if (r > l.demandee) return 'DEPASSE_DEMANDE'
  if (r > dispo) return 'DEPASSE_STOCK'
  return null
}

/** Lots remis : d'abord ceux qui ont été scannés, puis la règle « premier périmé, premier sorti ». */
export function repartir(l: LigneSortieSaisie, stock: LotEmplacementDto[], aujourdhui: string): LotReparti[] {
  const lots = lotsUtilisables(stock, l.produitId, aujourdhui)
  let reste = aRemettre(l, lots.reduce((s, x) => s + x.quantite, 0))
  const pris = new Map<number, number>()
  for (const lot of lots) {
    const impose = Math.min(l.imposes[lot.lotId] ?? 0, lot.quantite, reste)
    if (impose > 0) {
      pris.set(lot.lotId, impose)
      reste -= impose
    }
  }
  for (const lot of lots) {
    if (reste <= 0) break
    const deja = pris.get(lot.lotId) ?? 0
    const n = Math.min(lot.quantite - deja, reste)
    if (n > 0) {
      pris.set(lot.lotId, deja + n)
      reste -= n
    }
  }
  return lots
    .filter((lot) => pris.has(lot.lotId))
    .map((lot) => ({ lotId: lot.lotId, numeroLot: lot.numeroLot, datePeremption: lot.datePeremption, quantite: pris.get(lot.lotId)! }))
}

export function nouvelleLigne(lot: LotEmplacementDto): LigneSortieSaisie {
  return {
    produitId: lot.produitId,
    code: lot.produitCode,
    nom: lot.produitNom,
    formeDosage: lot.formeDosage,
    uniteBase: lot.uniteBase,
    unitesParBoite: lot.unitesParBoite,
    demandee: Number.NaN,
    remise: null,
    imposes: {},
  }
}

export type ErreurScan = 'INCONNU' | 'SECONDAIRE' | 'PAS_EN_STOCK' | 'LOT_ABSENT' | 'LOT_PERIME' | 'LOT_BLOQUE' | 'EPUISE'

export type ResultatScan =
  | { ok: true; lignes: LigneSortieSaisie[]; produitId: number; nom: string; numeroLot: string | null }
  | { ok: false; erreur: ErreurScan; nom?: string; numeroLot?: string }

/** Un scan ajoute une unité du produit lu ; si le code porte le lot, c'est ce lot qui est remis. */
export function scanner(
  lignes: LigneSortieSaisie[],
  stock: LotEmplacementDto[],
  d: Decodage,
  aujourdhui: string,
): ResultatScan {
  if (!d.produit) return { ok: false, erreur: d.type === 'HIBC_SECONDAIRE' ? 'SECONDAIRE' : 'INCONNU' }
  const produitId = d.produit.id
  const duProduit = stock.filter((l) => l.produitId === produitId && l.quantite > 0)
  const nom = d.produit.nom
  if (duProduit.length === 0) return { ok: false, erreur: 'PAS_EN_STOCK', nom }

  const existante = lignes.find((l) => l.produitId === produitId)
  const ligne = existante ?? nouvelleLigne(duProduit[0])
  const dispo = disponible(stock, produitId, aujourdhui)
  const actuelle = aRemettre(ligne, dispo)

  let numeroLot: string | null = null
  let imposes = ligne.imposes
  if (d.lotId !== null || d.numeroLot) {
    const lot = duProduit.find((l) => (d.lotId !== null ? l.lotId === d.lotId : l.numeroLot === d.numeroLot))
    const peremption = lot?.datePeremption ?? d.datePeremption
    if (peremption && peremption < aujourdhui) return { ok: false, erreur: 'LOT_PERIME', nom, numeroLot: d.numeroLot ?? lot?.numeroLot }
    if (!lot) return { ok: false, erreur: 'LOT_ABSENT', nom, numeroLot: d.numeroLot ?? undefined }
    if (lot.bloque) return { ok: false, erreur: 'LOT_BLOQUE', nom, numeroLot: lot.numeroLot }
    const deja = Math.min(imposes[lot.lotId] ?? 0, actuelle)
    if (deja + 1 > lot.quantite) return { ok: false, erreur: 'EPUISE', nom, numeroLot: lot.numeroLot }
    imposes = { ...imposes, [lot.lotId]: deja + 1 }
    numeroLot = lot.numeroLot
  }
  if (actuelle + 1 > dispo) return { ok: false, erreur: 'EPUISE', nom }

  const demandee = demandeeValide(ligne) ? Math.max(ligne.demandee, actuelle + 1) : 1
  const maj: LigneSortieSaisie = {
    ...ligne,
    demandee,
    remise: ligne.remise === null ? null : actuelle + 1,
    imposes,
  }
  return {
    ok: true,
    produitId,
    nom,
    numeroLot,
    lignes: existante ? lignes.map((l) => (l.produitId === produitId ? maj : l)) : [...lignes, maj],
  }
}
