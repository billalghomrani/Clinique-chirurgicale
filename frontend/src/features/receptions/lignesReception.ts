import type { ProduitResume } from '../produits/api'
import type { CodeSource, Decodage, ModeQuantite } from './api'

/** Ligne de réception en cours de saisie ; le prix reste du texte tant qu'il est édité. */
export type LigneBrouillon = {
  cle: string
  produit: ProduitResume
  numeroLot: string
  datePeremption: string
  mode: ModeQuantite
  quantite: number
  prixUnitaire: string
  codeSource: CodeSource
}

export type EtatLignes = {
  lignes: LigneBrouillon[]
  /** Ligne touchée par le dernier scan (mise en évidence, cible d'un code HIBC secondaire). */
  active: string | null
  /** Code dont le produit est inconnu : à lier ou à créer avant de continuer. */
  aResoudre: Decodage | null
  avertissement: 'CODE_INVALIDE' | 'SECONDAIRE_SANS_LIGNE' | null
}

export type ActionLignes =
  | { type: 'scan'; decodage: Decodage }
  | { type: 'ajouterProduit'; produit: ProduitResume }
  | { type: 'modifier'; cle: string; champs: Partial<LigneBrouillon> }
  | { type: 'supprimer'; cle: string }
  | { type: 'resolu' }
  | { type: 'vider' }

export const ETAT_INITIAL: EtatLignes = { lignes: [], active: null, aResoudre: null, avertissement: null }

let compteur = 0
const nouvelleCle = () => `ligne-${++compteur}`

/**
 * État repris d'une réception laissée en cours. Les lignes reçoivent de nouvelles clés : après un
 * rechargement de la page, le compteur repart de zéro et redonnerait les mêmes.
 */
export function reprendreLignes(lignes: LigneBrouillon[]): EtatLignes {
  return { ...ETAT_INITIAL, lignes: lignes.map((l) => ({ ...l, cle: nouvelleCle() })) }
}

/** Même normalisation que le serveur : espaces retirés, majuscules. */
export const normaliserLot = (lot: string) => lot.trim().toUpperCase()

/** Prix d'une boîte, ou d'une unité, à partir du prix de référence par unité de base. */
export function prixPourMode(produit: ProduitResume, mode: ModeQuantite): string {
  return mode === 'BOITE' ? (produit.prixAchat * produit.unitesParBoite).toFixed(2) : produit.prixAchat.toFixed(2)
}

function nouvelleLigne(produit: ProduitResume, codeSource: CodeSource, numeroLot = '', datePeremption = ''): LigneBrouillon {
  return {
    cle: nouvelleCle(),
    produit,
    numeroLot: numeroLot.trim(),
    datePeremption,
    mode: 'BOITE',
    quantite: 1,
    prixUnitaire: prixPourMode(produit, 'BOITE'),
    codeSource,
  }
}

/** Ajoute 1 à la ligne trouvée, ou crée la ligne ; dans les deux cas elle devient active. */
function cumuler(etat: EtatLignes, existante: LigneBrouillon | undefined, creer: () => LigneBrouillon): EtatLignes {
  if (existante) {
    return {
      ...etat,
      active: existante.cle,
      lignes: etat.lignes.map((l) => (l.cle === existante.cle ? { ...l, quantite: l.quantite + 1 } : l)),
    }
  }
  const ligne = creer()
  return { ...etat, active: ligne.cle, lignes: [...etat.lignes, ligne] }
}

const SOURCES: Partial<Record<Decodage['type'], CodeSource>> = {
  GS1: 'GS1_AVEC_LOT',
  HIBC: 'HIBC_AVEC_LOT',
  INTERNE: 'ETIQUETTE_INTERNE',
}

function appliquerScan(etat: EtatLignes, d: Decodage): EtatLignes {
  if (d.type === 'INVALIDE') return { ...etat, avertissement: 'CODE_INVALIDE' }

  if (d.type === 'HIBC_SECONDAIRE') {
    const active = etat.lignes.find((l) => l.cle === etat.active)
    if (!active || active.numeroLot.trim() !== '') return { ...etat, avertissement: 'SECONDAIRE_SANS_LIGNE' }
    return {
      ...etat,
      lignes: etat.lignes.map((l) =>
        l.cle === active.cle
          ? {
              ...l,
              numeroLot: (d.numeroLot ?? '').trim(),
              datePeremption: d.datePeremption ?? l.datePeremption,
              codeSource: 'HIBC_AVEC_LOT',
            }
          : l,
      ),
    }
  }

  const produit = d.produit
  if (!produit) return { ...etat, aResoudre: d }

  const lot = d.numeroLot ? normaliserLot(d.numeroLot) : ''
  if (lot) {
    const existante = etat.lignes.find((l) => l.produit.id === produit.id && normaliserLot(l.numeroLot) === lot)
    return cumuler(etat, existante, () => nouvelleLigne(produit, SOURCES[d.type] ?? 'CODE_FIXE', lot, d.datePeremption ?? ''))
  }
  const existante = etat.lignes.find((l) => l.produit.id === produit.id && l.numeroLot.trim() === '')
  return cumuler(etat, existante, () => nouvelleLigne(produit, 'CODE_FIXE'))
}

export function lignesReducer(etat: EtatLignes, action: ActionLignes): EtatLignes {
  const e = { ...etat, avertissement: null }
  switch (action.type) {
    case 'scan':
      return appliquerScan(e, action.decodage)
    case 'ajouterProduit': {
      const ligne = nouvelleLigne(action.produit, 'SANS_CODE')
      return { ...e, active: ligne.cle, lignes: [...e.lignes, ligne] }
    }
    case 'modifier':
      return { ...e, lignes: e.lignes.map((l) => (l.cle === action.cle ? { ...l, ...action.champs } : l)) }
    case 'supprimer':
      return { ...e, active: e.active === action.cle ? null : e.active, lignes: e.lignes.filter((l) => l.cle !== action.cle) }
    case 'resolu':
      return { ...e, aResoudre: null }
    case 'vider':
      return ETAT_INITIAL
  }
}

const PRIX = /^\d{1,10}([.,]\d{1,4})?$/

/** Prix saisi (virgule ou point) converti en nombre. */
export const prixNombre = (prix: string) => Number(prix.trim().replace(',', '.'))

/**
 * Erreurs par ligne (clés i18n), avant envoi au serveur. Une ligne sans erreur n'apparaît pas.
 * {@code aujourdhui} au format AAAA-MM-JJ : un produit qui périme aujourd'hui est accepté.
 */
export function validerLignes(lignes: LigneBrouillon[], aujourdhui: string): Record<string, string[]> {
  const occurrences = new Map<string, number>()
  const cleLot = (l: LigneBrouillon) => `${l.produit.id}|${normaliserLot(l.numeroLot)}`
  for (const l of lignes) {
    if (l.numeroLot.trim()) occurrences.set(cleLot(l), (occurrences.get(cleLot(l)) ?? 0) + 1)
  }

  const resultat: Record<string, string[]> = {}
  for (const l of lignes) {
    const erreurs: string[] = []
    if (!l.numeroLot.trim()) erreurs.push('reception.erreurs.lotRequis')
    if (!l.datePeremption) erreurs.push('reception.erreurs.peremptionRequise')
    else if (l.datePeremption < aujourdhui) erreurs.push('erreurs.PRODUIT_PERIME')
    if (!Number.isInteger(l.quantite) || l.quantite < 1) erreurs.push('reception.erreurs.quantite')
    if (!PRIX.test(l.prixUnitaire.trim())) erreurs.push('reception.erreurs.prix')
    if (l.numeroLot.trim() && (occurrences.get(cleLot(l)) ?? 0) > 1) erreurs.push('erreurs.LIGNES_EN_DOUBLE')
    if (erreurs.length > 0) resultat[l.cle] = erreurs
  }
  return resultat
}
