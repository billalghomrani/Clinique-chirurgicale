import type { Decodage } from '../receptions/api'
import type { LigneInventaireDto } from './api'

export type FiltreLignes = 'TOUS' | 'A_COMPTER' | 'ECARTS' | 'SANS_RAISON'
export type ModeLecture = 'UNITE' | 'BOITE'

export type ResultatLecture =
  | { ok: true; lotId: number; nom: string; numeroLot: string | null; unitesParBoite: number | null }
  | { ok: false; erreur: 'INCONNU' | 'LOT_INCONNU' | 'PRODUIT_ABSENT' | 'PLUSIEURS_LOTS'; nom?: string; lot?: string }

/**
 * Le lot que désigne un code lu pendant le comptage. Un code qui porte le lot suffit (même si le lot n'est pas
 * encore dans l'inventaire) ; un code produit seul ne suffit que si ce produit n'a qu'un lot dans l'inventaire.
 */
export function lotLu(lignes: LigneInventaireDto[], d: Decodage): ResultatLecture {
  if (!d.produit) return { ok: false, erreur: 'INCONNU' }
  const nom = d.produit.nom
  if (d.lotId != null) {
    const ligne = lignes.find((l) => l.lotId === d.lotId)
    return { ok: true, lotId: d.lotId, nom, numeroLot: ligne?.lotNumero ?? d.numeroLot, unitesParBoite: ligne?.unitesParBoite ?? d.produit.unitesParBoite }
  }
  if (d.numeroLot) return { ok: false, erreur: 'LOT_INCONNU', nom, lot: d.numeroLot }
  const duProduit = lignes.filter((l) => l.produitId === d.produit?.id)
  if (duProduit.length === 0) return { ok: false, erreur: 'PRODUIT_ABSENT', nom }
  if (duProduit.length > 1) return { ok: false, erreur: 'PLUSIEURS_LOTS', nom }
  const l = duProduit[0]
  return { ok: true, lotId: l.lotId, nom, numeroLot: l.lotNumero, unitesParBoite: l.unitesParBoite }
}

/** Unités ajoutées par une lecture : une unité, ou une boîte entière. */
export const quantiteParLecture = (mode: ModeLecture, unitesParBoite: number | null) =>
  mode === 'BOITE' ? Math.max(1, unitesParBoite ?? 1) : 1

export const aUnEcart = (l: LigneInventaireDto) => l.ecart != null && l.ecart !== 0

export function filtrerLignes(lignes: LigneInventaireDto[], filtre: FiltreLignes, recherche: string): LigneInventaireDto[] {
  const q = recherche.trim().toLowerCase()
  return lignes.filter((l) => {
    if (filtre === 'A_COMPTER' && l.quantiteComptee != null) return false
    if (filtre === 'ECARTS' && !aUnEcart(l)) return false
    if (filtre === 'SANS_RAISON' && !(aUnEcart(l) && !l.motifEcart)) return false
    if (!q) return true
    return l.produitNom.toLowerCase().includes(q) || l.produitCode.toLowerCase().includes(q) || l.lotNumero.toLowerCase().includes(q)
  })
}

/** Lecture d'une quantité saisie : vide → non compté, entier positif ou nul → quantité, sinon invalide. */
export function lireQuantite(texte: string): { valide: true; valeur: number | null } | { valide: false } {
  const t = texte.trim()
  if (t === '') return { valide: true, valeur: null }
  if (!/^\d+$/.test(t) || Number(t) > 1_000_000) return { valide: false }
  return { valide: true, valeur: Number(t) }
}
