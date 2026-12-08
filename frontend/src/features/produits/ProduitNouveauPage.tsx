import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import ProduitForm from './ProduitForm'
import './produits.css'

export default function ProduitNouveauPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('produits.nouveau')}</h1>
        </div>
      </div>
      <section className="panneau panneau-formulaire">
        <ProduitForm
          onEnregistre={(p) => navigate(`/produits/${p.id}`, { replace: true })}
          onAnnuler={() => navigate('/produits')}
        />
      </section>
    </>
  )
}
