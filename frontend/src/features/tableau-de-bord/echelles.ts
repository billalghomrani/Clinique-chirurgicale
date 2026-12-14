/** Couleurs des séries, toujours dans cet ordre (vérifiées pour les daltoniens dans cet ordre). */
export const SERIES = ['var(--color-chart-1)', 'var(--color-chart-2)', 'var(--color-chart-3)', 'var(--color-chart-4)']

/** Arrondit le maximum d'un axe vers 1, 2, 2,5 ou 5 × 10ⁿ pour des graduations lisibles. */
export function maximumRond(max: number): number {
  if (max <= 0) return 1
  const puissance = 10 ** Math.floor(Math.log10(max))
  const pas = [1, 2, 2.5, 5, 10].find((p) => p * puissance >= max) ?? 10
  return pas * puissance
}
