import type { KeyboardEvent } from 'react'

/** Séparateur de groupe GS1 (FNC1) que les lecteurs envoient en Ctrl+]. */
export const GS = '\u001D'

/**
 * Si la touche est le Ctrl+] d'un lecteur, écrit le séparateur GS à la place du curseur et renvoie true.
 * Sans cela, le navigateur n'écrit rien et le code GS1 à longueur variable devient illisible.
 */
export function insererGS(e: KeyboardEvent<HTMLInputElement>): boolean {
  if (!(e.ctrlKey && (e.key === ']' || e.code === 'BracketRight' || e.key === GS))) return false
  e.preventDefault()
  const input = e.currentTarget
  input.setRangeText(GS, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end')
  return true
}
