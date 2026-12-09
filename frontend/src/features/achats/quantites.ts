import type { TFunction } from 'i18next'
import { formatNombre } from '../../format'

/** Même règle que le bon imprimé : pas de « s » après une abréviation (ml, g) ni un mot finissant par s, x ou z. */
export function uniteAuPluriel(unite: string, n: number): string {
  const u = unite.trim()
  const invariable = u.length <= 2 || /[sxz]$/i.test(u)
  return n > 1 && !invariable ? `${u}s` : u
}

const unites = (n: number, uniteBase: string) => `${formatNombre(n)} ${uniteAuPluriel(uniteBase, n)}`

/** Quantité en unités de base, dite comme on la compte : « 3 boîtes », « 2 boîtes + 5 pièces », « 5 ml ». */
export function quantiteLisible(t: TFunction, quantiteUnites: number, unitesParBoite: number, uniteBase: string): string {
  const boites = unitesParBoite > 1 ? Math.floor(quantiteUnites / unitesParBoite) : 0
  if (boites === 0) return unites(quantiteUnites, uniteBase)
  const texteBoites = t('quantite.boite', { count: boites, n: formatNombre(boites) })
  const reste = quantiteUnites - boites * unitesParBoite
  return reste === 0 ? texteBoites : `${texteBoites} + ${unites(reste, uniteBase)}`
}
