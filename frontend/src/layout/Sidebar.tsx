import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import Icone from '../components/Icone'
import { urlLogo, useEtablissement } from '../features/etablissement/api'
import { MENU } from './menu'

export default function Sidebar() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const etablissement = useEtablissement()
  const groupes = MENU.filter((g) => !g.roles || aRole(...g.roles))

  return (
    <aside className="sidebar">
      <div className="sidebar-marque">
        <span className="sidebar-logo">
          {etablissement.data && <img src={urlLogo(etablissement.data.logoVersion)} alt="" />}
        </span>
        <div>
          <p className="sidebar-nom">{t('app.nom')}</p>
          <p className="sidebar-clinique">{etablissement.data?.nomCourt ?? t('app.clinique')}</p>
        </div>
      </div>
      <nav aria-label={t('menu.titre')}>
        {groupes.map((groupe, i) => {
          const items = groupe.items.filter((item) => !item.roles || aRole(...item.roles))
          return (
            <div className="sidebar-groupe" key={groupe.cle ?? i}>
              {groupe.cle && <p className="sidebar-groupe-titre">{t(`menu.${groupe.cle}`)}</p>}
              <ul>
                {items.map((item) => (
                  <li key={item.chemin}>
                    <NavLink to={item.chemin} className="sidebar-lien">
                      <Icone nom={item.icone} className="sidebar-icone" />
                      <span>{t(`menu.${item.cle}`)}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </nav>
    </aside>
  )
}
