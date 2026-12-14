import { Navigate, Outlet } from 'react-router'
import { useAuth, type Role } from './AuthContext'

/** Laisse passer les rôles donnés ; renvoie les autres vers leur propre accueil. */
export default function RequireRole({ roles, redirection }: { roles: Role[]; redirection: string }) {
  const { aRole } = useAuth()
  return aRole(...roles) ? <Outlet /> : <Navigate to={redirection} replace />
}

/** Page d'accueil : le tableau de bord, adapté au rôle (pharmacie satellite ou équipe centrale). */
export function Accueil() {
  return <Navigate to="/tableau-de-bord" replace />
}
