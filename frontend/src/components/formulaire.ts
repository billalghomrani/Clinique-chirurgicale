import { useEffect, useState } from 'react'
import { ApiError } from '../api/client'

/** Erreurs par champ renvoyées par le serveur (400 VALIDATION). */
export function champsErreur(e: unknown): Record<string, string> {
  return e instanceof ApiError && e.champs ? e.champs : {}
}

/** Valeur retardée : utile pour ne lancer la recherche qu'à la fin de la frappe. */
export function useDebounce<T>(valeur: T, delaiMs = 300): T {
  const [retardee, setRetardee] = useState(valeur)
  useEffect(() => {
    const minuteur = setTimeout(() => setRetardee(valeur), delaiMs)
    return () => clearTimeout(minuteur)
  }, [valeur, delaiMs])
  return retardee
}

/** Texte saisi nettoyé ; vide devient null (champ facultatif). */
export function texteOuNull(s: string): string | null {
  const t = s.trim()
  return t === '' ? null : t
}
