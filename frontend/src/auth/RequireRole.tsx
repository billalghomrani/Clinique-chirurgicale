import { Navigate, Outlet } from 'react-router'
import { useAuth, type Role } from './AuthContext'

/** Laisse passer les rôles donnés ; renvoie les autres vers leur propre accueil. */
export default function RequireRole({ roles, redirection }: { roles: Role[]; redirection: string }) {
  const { aRole } = useAuth()
  return aRole(...roles) ? <Outlet /> : <Navigate to={redirection} replace />
}

/** Page d'accueil : la pharmacie satellite ouvre sa pharmacie, l'équipe centrale le stock. */
export function Accueil() {
  const { aRole } = useAuth()
  return <Navigate to={aRole('SATELLITE') ? '/ma-pharmacie' : '/stock'} replace />
}
