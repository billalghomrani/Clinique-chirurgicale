import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import EmptyState from '../../components/EmptyState'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { useProduit } from '../produits/api'
import { useMouvements } from './api'
import TableMouvements from './TableMouvements'
import './stock.css'

const TAILLE = 30

export default function MouvementsPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const produitId = Number(params.get('produitId')) || undefined

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('mouvements.titre')}</h1>
          <p>{t('mouvements.intro')}</p>
        </div>
      </div>
      {produitId && <FiltreProduit id={produitId} />}
      {/* Changer de filtre repart de la première page. */}
      <ListeMouvements key={produitId ?? 'tous'} produitId={produitId} />
    </>
  )
}

function ListeMouvements({ produitId }: { produitId?: number }) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [page, setPage] = useState(0)
  const mouvements = useMouvements({ produitId, page, size: TAILLE })

  if (mouvements.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (mouvements.isError) return <p className="message-erreur">{message(mouvements.error)}</p>
  if (mouvements.data.content.length === 0)
    return (
      <div className="table-vide">
        <EmptyState titre={t('mouvements.vide')} texte={t('mouvements.videTexte')} />
      </div>
    )
  return (
    <>
      <TableMouvements mouvements={mouvements.data.content} sansProduit={produitId !== undefined} />
      <Pagination page={page} total={mouvements.data.total} size={TAILLE} onPage={setPage} />
    </>
  )
}

function FiltreProduit({ id }: { id: number }) {
  const { t } = useTranslation()
  const produit = useProduit(id)
  return (
    <p className="filtre-actif">
      {t('mouvements.filtreProduit', { nom: produit.data?.nom ?? '…' })} <Link to="/mouvements">{t('mouvements.toutVoir')}</Link>
    </p>
  )
}
