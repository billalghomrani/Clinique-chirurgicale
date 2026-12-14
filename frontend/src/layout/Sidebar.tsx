import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import Icone from '../components/Icone'
import { useCompteurs } from '../features/demandes/api'
import { urlLogo, useEtablissement } from '../features/etablissement/api'
import { menuVisible } from './menu'

type Props = { reduit?: boolean; onBasculer?: () => void }

/** Menu latéral ; replié, il ne garde que les icônes (le nom reste lu par les lecteurs d'écran et en infobulle). */
export default function Sidebar({ reduit = false, onBasculer }: Props) {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const etablissement = useEtablissement()
  const compteurs = useCompteurs()
  const groupes = menuVisible(aRole)

  return (
    <aside className={reduit ? 'sidebar sidebar--reduite' : 'sidebar'}>
      <div className="sidebar-marque">
        <span className="sidebar-logo">
          {etablissement.data && <img src={urlLogo(etablissement.data.logoVersion)} alt="" />}
        </span>
        <div className="sidebar-titres">
          <p className="sidebar-nom">{t('app.nom')}</p>
          <p className="sidebar-clinique">{etablissement.data?.nomCourt ?? t('app.clinique')}</p>
        </div>
      </div>
      {onBasculer && (
        <button
          type="button"
          className="sidebar-bascule"
          onClick={onBasculer}
          aria-expanded={!reduit}
          title={reduit ? t('menu.deplier') : t('menu.replier')}
        >
          <Icone nom="menu" className="sidebar-icone" />
          <span className="sidebar-texte">{reduit ? t('menu.deplier') : t('menu.replier')}</span>
        </button>
      )}
      <nav aria-label={t('menu.titre')}>
        {groupes.map((groupe, i) => {
          const items = groupe.items
          return (
            <div className="sidebar-groupe" key={groupe.cle ?? i}>
              {groupe.cle && <p className="sidebar-groupe-titre sidebar-texte">{t(`menu.${groupe.cle}`)}</p>}
              <ul>
                {items.map((item) => {
                  const n = item.compteur ? (compteurs.data?.[item.compteur] ?? 0) : 0
                  // « Ma pharmacie » ne reste pas marquée quand « Mouvements » (/ma-pharmacie/mouvements) est ouvert.
                  const end = items.some((autre) => autre.chemin.startsWith(`${item.chemin}/`))
                  const libelle = t(`menu.${item.cle}`)
                  return (
                    <li key={item.chemin}>
                      <NavLink
                        to={item.chemin}
                        end={end}
                        className="sidebar-lien"
                        title={reduit ? libelle : undefined}
                        // Le lien porte le nombre dans son nom accessible : « À réceptionner 2 en attente ».
                        aria-label={n > 0 ? `${libelle} ${t('menu.compteurAria', { n })}` : undefined}
                      >
                        <Icone nom={item.icone} className="sidebar-icone" />
                        <span className="sidebar-texte">{libelle}</span>
                        {n > 0 && (
                          <span className="sidebar-badge" aria-hidden="true">
                            {n}
                          </span>
                        )}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </nav>
    </aside>
  )
}
