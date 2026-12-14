import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Link, Outlet } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import Button from '../components/Button'
import Icone from '../components/Icone'
import { useCompteurs } from '../features/demandes/api'
import { initiales } from './initiales'
import RechercheRapide from './RechercheRapide'
import Sidebar from './Sidebar'
import './layout.css'

const CLE_MENU_REDUIT = 'pharmacie.menuReduit'

function lireMenuReduit(): boolean {
  try {
    return localStorage.getItem(CLE_MENU_REDUIT) === '1'
  } catch {
    return false
  }
}

const dateDuJour = new Intl.DateTimeFormat('fr-DZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export default function AppLayout() {
  const { t } = useTranslation()
  const { me, deconnecter } = useAuth()
  const compteurs = useCompteurs()
  const alertes = compteurs.data?.alertes ?? 0
  const [reduit, setReduit] = useState(lireMenuReduit)

  function basculer() {
    setReduit((r) => {
      try {
        localStorage.setItem(CLE_MENU_REDUIT, r ? '0' : '1')
      } catch {
        // stockage indisponible (navigation privée) : le choix vaut pour cette visite seulement
      }
      return !r
    })
  }

  return (
    <div className={reduit ? 'app app--menu-reduit' : 'app'}>
      <Sidebar reduit={reduit} onBasculer={basculer} />
      <div className="app-colonne">
        <header className="topbar">
          <div className="topbar-debut">
            <p className="topbar-date">{dateDuJour.format(new Date())}</p>
            {me && <RechercheRapide />}
          </div>
          {me && (
            <div className="topbar-utilisateur">
              <Link
                to="/alertes"
                className="topbar-alertes"
                aria-label={alertes > 0 ? t('navigation.alertesN', { count: alertes }) : t('menu.alertes')}
                title={t('menu.alertes')}
              >
                <Icone nom="cloche" className="topbar-cloche" />
                {alertes > 0 && (
                  <span className="topbar-alertes-nombre" aria-hidden="true">
                    {alertes > 99 ? '99+' : alertes}
                  </span>
                )}
              </Link>
              <span className="topbar-avatar" aria-hidden="true">
                {initiales(me.nomComplet)}
              </span>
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
