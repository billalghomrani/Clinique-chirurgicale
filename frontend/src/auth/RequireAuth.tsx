import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './AuthContext'

/** Laisse passer les utilisateurs connectés ; les autres vont à la page de connexion. */
export default function RequireAuth() {
  const { me, chargement, deconnexionVolontaire } = useAuth()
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
    // Session expirée : on revient ensuite à la même page. Déconnexion volontaire : la personne suivante part de l'accueil.
    const from = deconnexionVolontaire ? undefined : location.pathname + location.search
    return <Navigate to="/connexion" replace state={from ? { from } : null} />
  }
  return <Outlet />
}
