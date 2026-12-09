import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router'
import Button from '../components/Button'
import { useErrorMessage } from '../components/useErrorMessage'
import { urlLogo, useEtablissement } from '../features/etablissement/api'
import { useAuth } from './AuthContext'
import './auth.css'

export default function LoginPage() {
  const { t } = useTranslation()
  const { me, connecter } = useAuth()
  const etablissement = useEtablissement()
  const navigate = useNavigate()
  const location = useLocation()
  const message = useErrorMessage()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  const destination = (location.state as { from?: string } | null)?.from ?? '/stock'
  if (me && !envoi) return <Navigate to={destination} replace />

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    setErreur(null)
    setEnvoi(true)
    try {
      await connecter(username.trim(), password)
      navigate(destination, { replace: true })
    } catch (err) {
      setErreur(message(err))
      setEnvoi(false)
    }
  }

  return (
    <div className="connexion">
      <div className="connexion-marque">
        <span className="connexion-logo">
          {etablissement.data && <img src={urlLogo(etablissement.data.logoVersion)} alt="" />}
        </span>
        <p className="connexion-nom">{t('app.nom')}</p>
        <p className="connexion-clinique">{etablissement.data?.nomFr ?? t('app.clinique')}</p>
      </div>
      <main className="connexion-panneau">
        <form className="connexion-formulaire" onSubmit={soumettre} noValidate>
          <h1>{t('auth.titre')}</h1>
          <label className="connexion-champ">
            <span>{t('auth.utilisateur')}</span>
            <input
              name="username"
              autoComplete="username"
              autoFocus
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className="connexion-champ">
            <span>{t('auth.motDePasse')}</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {erreur && (
            <p className="connexion-erreur" role="alert">
              {erreur}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={envoi || !username.trim() || !password}>
            {envoi ? t('auth.connexionEnCours') : t('auth.seConnecter')}
          </Button>
        </form>
      </main>
    </div>
  )
}
