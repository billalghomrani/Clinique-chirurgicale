import type { LigneBonDto } from '../achats/api'
import type { LigneBrouillon } from './lignesReception'

/** Une ligne du bon face à la réception en cours ; toutes les quantités en unités de base. */
export type LigneComparee = {
  produitId: number
  produitNom: string
  uniteBase: string
  unitesParBoite: number
  commande: number
  dejaRecu: number
  maintenant: number
  reste: number
  depasse: boolean
}

/** Unités de base d'une ligne de réception ; une quantité en cours de saisie (invalide) compte zéro. */
function unites(l: LigneBrouillon): number {
  if (!Number.isInteger(l.quantite) || l.quantite < 0) return 0
  return l.mode === 'BOITE' ? l.quantite * l.produit.unitesParBoite : l.quantite
}

/**
 * Compare la réception en cours au bon : commandé, déjà reçu (réceptions précédentes), reçu maintenant
 * et reste ; {@code horsBon} rassemble les produits reçus que le bon ne demandait pas.
 */
export function comparerAuBon(bon: LigneBonDto[], lignes: LigneBrouillon[]): { lignes: LigneComparee[]; horsBon: Set<number> } {
  const recu = new Map<number, number>()
  for (const l of lignes) recu.set(l.produit.id, (recu.get(l.produit.id) ?? 0) + unites(l))
  const demandes = new Set(bon.map((b) => b.produitId))
  return {
    lignes: bon.map((b) => {
      const maintenant = recu.get(b.produitId) ?? 0
      return {
        produitId: b.produitId,
        produitNom: b.produitNom,
        uniteBase: b.uniteBase,
        unitesParBoite: b.unitesParBoite,
        commande: b.quantiteUnites,
        dejaRecu: b.recuUnites,
        maintenant,
        reste: Math.max(0, b.quantiteUnites - b.recuUnites - maintenant),
        depasse: b.recuUnites + maintenant > b.quantiteUnites,
      }
    }),
    horsBon: new Set(lignes.map((l) => l.produit.id).filter((id) => !demandes.has(id))),
  }
}
