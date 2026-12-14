import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import Button from '../components/Button'
import Icone from '../components/Icone'
import Sidebar from './Sidebar'
import './layout.css'

const dateDuJour = new Intl.DateTimeFormat('fr-DZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export default function AppLayout() {
  const { t } = useTranslation()
  const { me, deconnecter } = useAuth()

  return (
    <div className="app">
      <Sidebar />
      <div className="app-colonne">
        <header className="topbar">
          <p className="topbar-date">{dateDuJour.format(new Date())}</p>
          {me && (
            <div className="topbar-utilisateur">
              <span className="topbar-nom">{me.nomComplet}</span>
              {me.role === 'SATELLITE' ? (
                <span className="topbar-pharmacie">{me.emplacementNom}</span>
              ) : (
                <span className="topbar-role">{t(`roles.${me.role}`)}</span>
              )}
              <Button variant="ghost" taille="petite" onClick={() => void deconnecter()}>
                <Icone nom="deconnexion" />
                {t('auth.seDeconnecter')}
              </Button>
            </div>
          )}
        </header>
        <main className="app-contenu">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
