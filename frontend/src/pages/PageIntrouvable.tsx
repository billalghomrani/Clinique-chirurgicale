import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

/** Adresse qui ne correspond à aucun écran. */
export default function PageIntrouvable() {
  const { t } = useTranslation()
  return (
    <section className="page-introuvable">
      <h1>{t('commun.pageIntrouvable')}</h1>
      <p>{t('commun.pageIntrouvableTexte')}</p>
      <Link to="/stock">{t('commun.retourStock')}</Link>
    </section>
  )
}
