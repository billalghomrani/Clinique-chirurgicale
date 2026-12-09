import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiFetch, ensureCsrf, EVENEMENT_NON_AUTHENTIFIE } from '../api/client'
import { queryClient } from '../api/queryClient'

export type Role = 'ADMIN' | 'PHARMACIEN' | 'PREPARATEUR' | 'CONSULTATION' | 'SATELLITE'

/** Rôles de l'équipe de la pharmacie centrale (tout sauf les pharmacies satellites). */
export const ROLES_CENTRAUX: Role[] = ['ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'CONSULTATION']

export type Me = {
  id: number
  username: string
  nomComplet: string
  role: Role
  /** Pharmacie satellite du compte (null pour l'équipe centrale). */
  emplacementId: number | null
  emplacementNom: string | null
}

export type AuthValeur = {
  me: Me | null
  chargement: boolean
  connecter(username: string, password: string): Promise<void>
  deconnecter(): Promise<void>
  aRole(...roles: Role[]): boolean
  /** Vrai après un clic sur « Se déconnecter » (et non une session expirée). */
  deconnexionVolontaire?: boolean
}

export const AuthContext = createContext<AuthValeur | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [chargement, setChargement] = useState(true)
  const [deconnexionVolontaire, setDeconnexionVolontaire] = useState(false)

  useEffect(() => {
    let actif = true
    apiFetch<Me>('/api/auth/me')
      .then((m) => actif && setMe(m))
      .catch(() => actif && setMe(null))
      .finally(() => actif && setChargement(false))
    const sessionPerdue = () => {
      setMe(null)
      queryClient.clear()
    }
    window.addEventListener(EVENEMENT_NON_AUTHENTIFIE, sessionPerdue)
    return () => {
      actif = false
      window.removeEventListener(EVENEMENT_NON_AUTHENTIFIE, sessionPerdue)
    }
  }, [])

  const connecter = useCallback(async (username: string, password: string) => {
    await ensureCsrf()
    setDeconnexionVolontaire(false)
    setMe(await apiFetch<Me>('/api/auth/login', { method: 'POST', json: { username, password } }))
  }, [])

  const deconnecter = useCallback(async () => {
    try {
      await apiFetch<void>('/api/auth/logout', { method: 'POST' })
    } finally {
      setDeconnexionVolontaire(true)
      setMe(null)
      queryClient.clear()
    }
  }, [])

  const aRole = useCallback((...roles: Role[]) => me !== null && roles.includes(me.role), [me])

  const valeur = useMemo(
    () => ({ me, chargement, connecter, deconnecter, aRole, deconnexionVolontaire }),
    [me, chargement, connecter, deconnecter, aRole, deconnexionVolontaire],
  )
  return <AuthContext.Provider value={valeur}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValeur {
  const valeur = useContext(AuthContext)
  if (!valeur) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return valeur
}
