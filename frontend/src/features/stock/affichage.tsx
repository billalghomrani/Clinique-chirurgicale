import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Badge from '../../components/Badge'
import { formatDate, formatNombre, joursAvant } from '../../format'
import { etatPeremption } from './peremption'

/** Date du jour, lue une fois à l'affichage de l'écran. */
function useAujourdhui(): Date {
  const [aujourdhui] = useState(() => new Date())
  return aujourdhui
}

/**
 * Étiquette de lot : le numéro, bordé du côté du début de la couleur de sa péremption.
 * C'est le repère visuel de l'application : un lot se reconnaît partout de la même façon.
 */
export function EtiquetteLot({ numero, datePeremption }: { numero: string; datePeremption?: string | null }) {
  const etat = etatPeremption(datePeremption ?? null, useAujourdhui())
  return <span className={`etiquette-lot${etat ? ` etiquette-lot-${etat}` : ''}`}>{numero}</span>
}

/** Date de péremption suivie, si besoin, de l'alerte : « Dans 12 j » ou « Périmé ». */
export function DatePeremption({ iso }: { iso: string | null }) {
  const { t } = useTranslation()
  const aujourdhui = useAujourdhui()
  if (!iso) return <span className="muet">{t('stock.aucunePeremption')}</span>
  const etat = etatPeremption(iso, aujourdhui)
  return (
    <span className="date-peremption">
      {formatDate(iso)}
      {etat === 'perime' && <Badge ton="danger">{t('stock.perime')}</Badge>}
      {etat === 'proche' && <Badge ton="alerte">{t('stock.dansJours', { n: joursAvant(iso, aujourdhui) })}</Badge>}
    </span>
  )
}

/** Quantité suivie de son unité, en plus discret. */
export function Quantite({ n, unite }: { n: number; unite: string }) {
  return (
    <span className="quantite">
      {formatNombre(n)} <span className="muet">{unite}</span>
    </span>
  )
}
