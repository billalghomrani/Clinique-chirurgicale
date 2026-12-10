/** Lot disponible à la pharmacie centrale pour un produit de la demande (GET /api/demandes/{id}/lots-centraux). */
export type LotCentral = { produitId: number; lotId: number; numeroLot: string; datePeremption: string; quantite: number }

/** Quantité d'un lot mise de côté pour une ligne de la demande. */
export type LotPrepare = { lotId: number; numeroLot: string; datePeremption: string; quantite: number }

/** Lots préparés, par identifiant de ligne de la demande. */
export type Preparation = Record<number, LotPrepare[]>

export type LignePreparable = { id: number; produitId: number; accordee: number; unitesParBoite: number }

export type ErreurScan = 'HORS_DEMANDE' | 'ACCORDE_ATTEINT' | 'LOT_INDISPONIBLE' | 'LOT_EPUISE'

export type ResultatScan =
  | { ok: true; preparation: Preparation; ligneId: number; lot: LotCentral; ajoute: number; horsFefo: boolean }
  | { ok: false; erreur: ErreurScan }

const somme = (lots: LotPrepare[]) => lots.reduce((s, l) => s + l.quantite, 0)

/** Quantité déjà préparée pour une ligne. */
export const prepare = (p: Preparation, ligneId: number) => somme(p[ligneId] ?? [])

/** Quantité déjà prise d'un lot, toutes lignes confondues. */
export const prisDuLot = (p: Preparation, lotId: number) =>
  Object.values(p).reduce((s, lots) => s + somme(lots.filter((l) => l.lotId === lotId)), 0)

/** Ce qui reste d'un lot une fois la préparation servie. */
export const resteDuLot = (lot: LotCentral, p: Preparation) => lot.quantite - prisDuLot(p, lot.lotId)

const parPeremption = (a: LotCentral, b: LotCentral) => a.datePeremption.localeCompare(b.datePeremption) || a.lotId - b.lotId

/** Premier lot à sortir (le plus proche de la péremption) qui a encore du stock après la préparation. */
export function lotFefo(lots: LotCentral[], p: Preparation): LotCentral | null {
  return [...lots].sort(parPeremption).find((l) => resteDuLot(l, p) > 0) ?? null
}

/** Ajoute une lecture de code : une boîte du lot, sans dépasser l'accordé ni le stock du lot. */
export function ajouterScan(
  p: Preparation,
  lignes: LignePreparable[],
  produitId: number,
  lotId: number | null,
  lotsCentraux: LotCentral[],
): ResultatScan {
  const ligne = lignes.find((l) => l.produitId === produitId && l.accordee > 0)
  if (!ligne) return { ok: false, erreur: 'HORS_DEMANDE' }
  const lotsProduit = lotsCentraux.filter((l) => l.produitId === produitId)
  const lot = lotId === null ? lotFefo(lotsProduit, p) : lotsProduit.find((l) => l.lotId === lotId)
  const resteAccorde = ligne.accordee - prepare(p, ligne.id)
  if (resteAccorde <= 0) return { ok: false, erreur: 'ACCORDE_ATTEINT' }
  if (!lot) return { ok: false, erreur: lotId === null && lotsProduit.length > 0 ? 'LOT_EPUISE' : 'LOT_INDISPONIBLE' }
  const ajoute = Math.min(Math.max(ligne.unitesParBoite, 1), resteAccorde, resteDuLot(lot, p))
  if (ajoute <= 0) return { ok: false, erreur: 'LOT_EPUISE' }

  const horsFefo = lotsProduit.some((l) => l.datePeremption < lot.datePeremption && resteDuLot(l, p) > 0)
  const lots = p[ligne.id] ?? []
  const present = lots.some((l) => l.lotId === lot.lotId)
  const suivants = present
    ? lots.map((l) => (l.lotId === lot.lotId ? { ...l, quantite: l.quantite + ajoute } : l))
    : [...lots, { lotId: lot.lotId, numeroLot: lot.numeroLot, datePeremption: lot.datePeremption, quantite: ajoute }]
  return { ok: true, preparation: { ...p, [ligne.id]: suivants }, ligneId: ligne.id, lot, ajoute, horsFefo }
}

/** Plus grande quantité possible pour un lot d'une ligne, compte tenu du reste de la préparation. */
export function plafondLot(p: Preparation, ligne: LignePreparable, lot: LotCentral | undefined, lotId: number): number {
  const autresLignes = prepare(p, ligne.id) - somme((p[ligne.id] ?? []).filter((l) => l.lotId === lotId))
  const autresDuLot = prisDuLot(p, lotId) - somme((p[ligne.id] ?? []).filter((l) => l.lotId === lotId))
  const stock = lot ? lot.quantite - autresDuLot : 0
  return Math.max(0, Math.min(ligne.accordee - autresLignes, stock))
}
