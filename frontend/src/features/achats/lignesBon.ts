import type { ProduitResume } from '../produits/api'
import type { ModeQuantite } from '../receptions/api'
import type { BonDto } from './api'

/** Ligne d'un bon en cours de saisie ; une seule ligne par produit. Quantité NaN tant que le champ est invalide. */
export type LigneBonSaisie = {
  produit: ProduitResume & { formeDosage?: string | null }
  mode: ModeQuantite
  quantite: number
}

/** {@code active} : produit de la dernière ligne ajoutée ou augmentée, mis en évidence. */
export type EtatLignesBon = { lignes: LigneBonSaisie[]; active: number | null }

export type ActionLignesBon =
  | { type: 'ajouter'; produit: LigneBonSaisie['produit'] }
  | { type: 'modifier'; produitId: number; champs: Partial<Pick<LigneBonSaisie, 'mode' | 'quantite'>> }
  | { type: 'retirer'; produitId: number }

export const ETAT_INITIAL_BON: EtatLignesBon = { lignes: [], active: null }

/** Un produit déjà présent n'ajoute pas de ligne : sa quantité augmente d'une unité de saisie. */
export function lignesBonReducer(etat: EtatLignesBon, action: ActionLignesBon): EtatLignesBon {
  switch (action.type) {
    case 'ajouter': {
      const id = action.produit.id
      const existe = etat.lignes.some((l) => l.produit.id === id)
      const lignes = existe
        ? etat.lignes.map((l) =>
            l.produit.id === id ? { ...l, quantite: Number.isInteger(l.quantite) ? l.quantite + 1 : 1 } : l,
          )
        : [...etat.lignes, { produit: action.produit, mode: 'BOITE' as const, quantite: 1 }]
      return { lignes, active: id }
    }
    case 'modifier':
      return {
        ...etat,
        lignes: etat.lignes.map((l) => (l.produit.id === action.produitId ? { ...l, ...action.champs } : l)),
      }
    case 'retirer':
      return {
        lignes: etat.lignes.filter((l) => l.produit.id !== action.produitId),
        active: etat.active === action.produitId ? null : etat.active,
      }
  }
}

/** Lignes d'un brouillon enregistré, reprises pour modification. */
export function etatDepuisBon(bon: BonDto): EtatLignesBon {
  return {
    active: null,
    lignes: bon.lignes.map((l) => ({
      produit: {
        id: l.produitId,
        code: l.produitCode,
        nom: l.produitNom,
        formeDosage: l.formeDosage,
        uniteBase: l.uniteBase,
        unitesParBoite: l.unitesParBoite,
        prixAchat: 0,
      },
      mode: l.mode,
      quantite: l.quantite,
    })),
  }
}

/** Plafond de saisie : au-delà, c'est presque sûrement une erreur de frappe (même limite que le serveur). */
export const UNITES_MAX = 1_000_000

export const unitesLigne = (l: LigneBonSaisie) => (l.mode === 'BOITE' ? l.quantite * l.produit.unitesParBoite : l.quantite)

export const quantiteValide = (l: LigneBonSaisie) =>
  Number.isInteger(l.quantite) && l.quantite >= 1 && unitesLigne(l) <= UNITES_MAX
