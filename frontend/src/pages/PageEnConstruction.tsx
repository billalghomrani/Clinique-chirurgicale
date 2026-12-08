import { useTranslation } from 'react-i18next'

/** Écran pas encore réalisé : indique simplement son nom. */
export default function PageEnConstruction({ titre }: { titre: string }) {
  const { t } = useTranslation()
  return (
    <section className="en-construction">
      <h1>{titre}</h1>
      <p>{t('commun.enConstruction')}</p>
    </section>
  )
}
