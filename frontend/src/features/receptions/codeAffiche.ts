/** Rend visible le séparateur GS1 (invisible) d'un code scanné, pour diagnostiquer le lecteur. */
export const afficherCode = (valeur: string) => valeur.replaceAll('\u001D', '␝')
