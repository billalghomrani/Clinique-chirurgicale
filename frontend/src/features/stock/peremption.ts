import { ALERTE_PEREMPTION_JOURS } from '../../config'
import { joursAvant } from '../../format'

export type EtatPeremption = 'ok' | 'proche' | 'perime'

/**
 * État d'une date de péremption (AAAA-MM-JJ) : périmé avant aujourd'hui, proche jusqu'à
 * ALERTE_PEREMPTION_JOURS jours (aujourd'hui compris), correct au-delà.
 */
export function etatPeremption(iso: string | null, aujourdhui: Date): EtatPeremption | null {
  if (!iso) return null
  const jours = joursAvant(iso, aujourdhui)
  if (jours < 0) return 'perime'
  return jours <= ALERTE_PEREMPTION_JOURS ? 'proche' : 'ok'
}
