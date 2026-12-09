import type { LigneBrouillon } from './lignesReception'

export type EnteteReception = { fournisseurId: string; numeroBl: string; dateReception: string }

/** Réception commencée mais pas encore validée, gardée dans le navigateur pour ne pas perdre les scans. */
export type Brouillon = { entete: EnteteReception; lignes: LigneBrouillon[] }

const cle = (utilisateurId: number) => `pharma.reception.brouillon.v1.${utilisateurId}`

/** Brouillon de cet utilisateur sur ce poste, ou null (aucun, ou illisible). */
export function lireBrouillon(utilisateurId: number): Brouillon | null {
  try {
    const brut = localStorage.getItem(cle(utilisateurId))
    if (!brut) return null
    const b = JSON.parse(brut) as Brouillon
    return b && typeof b.entete === 'object' && Array.isArray(b.lignes) && b.lignes.length > 0 ? b : null
  } catch {
    return null
  }
}

/** Garde le brouillon ; sans ligne, il n'y a rien à reprendre et il est effacé. */
export function enregistrerBrouillon(utilisateurId: number, brouillon: Brouillon) {
  try {
    if (brouillon.lignes.length === 0) localStorage.removeItem(cle(utilisateurId))
    else localStorage.setItem(cle(utilisateurId), JSON.stringify(brouillon))
  } catch {
    // Stockage plein ou interdit : la réception continue, seule la reprise est perdue.
  }
}

export function effacerBrouillon(utilisateurId: number) {
  try {
    localStorage.removeItem(cle(utilisateurId))
  } catch {
    // Stockage interdit : rien à effacer.
  }
}
