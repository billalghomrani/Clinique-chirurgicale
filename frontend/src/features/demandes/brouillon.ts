/** Travail en cours gardé dans le navigateur de ce poste, pour le reprendre après un rechargement. */

/** Valeur gardée sous cette clé, ou null (aucune, ou illisible). */
export function lireBrouillon<T>(cle: string): T | null {
  try {
    const brut = localStorage.getItem(cle)
    return brut ? (JSON.parse(brut) as T) : null
  } catch {
    return null
  }
}

/** Garde la valeur ; quand il n'y a rien à reprendre ({@code vide}), la clé est effacée. */
export function enregistrerBrouillon<T>(cle: string, valeur: T, vide: boolean) {
  try {
    if (vide) localStorage.removeItem(cle)
    else localStorage.setItem(cle, JSON.stringify(valeur))
  } catch {
    // Stockage plein ou interdit : le travail continue, seule la reprise est perdue.
  }
}

export function effacerBrouillon(cle: string) {
  try {
    localStorage.removeItem(cle)
  } catch {
    // Stockage interdit : rien à effacer.
  }
}
