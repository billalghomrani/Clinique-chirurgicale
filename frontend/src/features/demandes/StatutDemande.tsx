import { useTranslation } from 'react-i18next'
import Badge, { type Ton } from '../../components/Badge'
import type { StatutDemande as Statut } from './api'

const TONS: Record<Statut, Ton> = {
  BROUILLON: 'neutre',
  ENVOYEE: 'info',
  VALIDEE: 'info',
  EXPEDIEE: 'alerte',
  RECUE: 'succes',
  RECUE_ECART: 'alerte',
  CLOTUREE: 'neutre',
  REFUSEE: 'danger',
  ANNULEE: 'neutre',
}

/** Statut d'une demande, en badge coloré. */
export default function StatutDemande({ statut }: { statut: Statut }) {
  const { t } = useTranslation()
  return <Badge ton={TONS[statut]}>{t(`demandes.statuts.${statut}`)}</Badge>
}
