import { useTranslation } from 'react-i18next'
import Badge, { type Ton } from '../../components/Badge'
import type { StatutBon } from './api'

const TONS: Record<StatutBon, Ton> = {
  BROUILLON: 'neutre',
  ENVOYE: 'info',
  RECU_PARTIEL: 'alerte',
  RECU: 'succes',
  CLOTURE: 'neutre',
  ANNULE: 'danger',
}

export default function StatutBonBadge({ statut }: { statut: StatutBon }) {
  const { t } = useTranslation()
  return <Badge ton={TONS[statut]}>{t(`achats.statuts.${statut}`)}</Badge>
}
