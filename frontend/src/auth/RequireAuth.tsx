import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './AuthContext'

/** Laisse passer les utilisateurs connectés ; les autres vont à la page de connexion. */
export default function RequireAuth() {
  const { me, chargement } = useAuth()
  const location = useLocation()
  const { t } = useTranslation()
  if (chargement) {
    return (
      <p className="chargement-page" role="status">
        {t('commun.chargement')}
      </p>
    )
  }
  if (!me) {
    return <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />
  }
  return <Outlet />
}
