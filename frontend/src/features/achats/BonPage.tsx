import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { useErrorMessage } from '../../components/useErrorMessage'
import { useBon } from './api'
import BonDetail from './BonDetail'
import BonEditeur from './BonEditeur'

/** Un brouillon s'ouvre en saisie pour le pharmacien ; tout autre bon s'affiche en lecture. */
export default function BonPage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const bon = useBon(id)

  if (bon.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (bon.isError) {
    const introuvable = bon.error instanceof ApiError && bon.error.status === 404
    return (
      <div className="formulaire">
        <p className="message-erreur">{introuvable ? t('achats.introuvable') : message(bon.error)}</p>
        <Link to="/achats">{t('achats.retourListe')}</Link>
      </div>
    )
  }
  if (bon.data.statut === 'BROUILLON' && aRole('PHARMACIEN')) return <BonEditeur key={bon.data.id} bon={bon.data} />
  return <BonDetail bon={bon.data} />
}
