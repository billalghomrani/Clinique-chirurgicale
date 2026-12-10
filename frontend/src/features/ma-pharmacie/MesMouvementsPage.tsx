import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import EmptyState from '../../components/EmptyState'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import '../stock/stock.css'
import TableMouvements from '../stock/TableMouvements'
import { useMesMouvements } from './api'

const TAILLE = 30

export default function MesMouvementsPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [page, setPage] = useState(0)
  const mouvements = useMesMouvements(page, TAILLE)

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('maPharmacie.mouvementsTitre')}</h1>
          <p>{t('maPharmacie.mouvementsIntro')}</p>
        </div>
      </div>
      {mouvements.isPending && <p role="status">{t('commun.chargement')}</p>}
      {mouvements.isError && <p className="message-erreur">{message(mouvements.error)}</p>}
      {mouvements.data &&
        (mouvements.data.content.length === 0 ? (
          <div className="table-vide">
            <EmptyState titre={t('mouvements.vide')} texte={t('maPharmacie.mouvementsVideTexte')} />
          </div>
        ) : (
          <>
            <TableMouvements mouvements={mouvements.data.content} satellite />
            <Pagination page={page} total={mouvements.data.total} size={TAILLE} onPage={setPage} />
          </>
        ))}
    </>
  )
}
