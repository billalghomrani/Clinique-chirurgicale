import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Icone from '../../components/Icone'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatMontant, formatNombre } from '../../format'
import { ROLES_ECRITURE_PRODUIT } from '../produits/api'
import { useReceptions, type ReceptionResumeDto } from './api'

const TAILLE = 20

export default function ReceptionsPage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const [page, setPage] = useState(0)
  const receptions = useReceptions(page, TAILLE)
  const peutRecevoir = aRole(...ROLES_ECRITURE_PRODUIT)
  const nouvelle = (
    <Link className="btn btn-primary" to="/receptions/nouvelle">
      <Icone nom="reception" />
      {t('reception.nouvelle')}
    </Link>
  )

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('receptions.titre')}</h1>
          <p>{t('receptions.intro')}</p>
        </div>
        {peutRecevoir && nouvelle}
      </div>
      {receptions.isPending && <p role="status">{t('commun.chargement')}</p>}
      {receptions.isError && <p className="message-erreur">{message(receptions.error)}</p>}
      {receptions.data && (
        <>
          <DataTable<ReceptionResumeDto>
            legende={t('receptions.titre')}
            lignes={receptions.data.content}
            cleLigne={(r) => r.id}
            onLigne={(r) => navigate(`/receptions/${r.id}`)}
            vide={<EmptyState titre={t('receptions.vide')} texte={t('receptions.videTexte')} action={peutRecevoir ? nouvelle : undefined} />}
            colonnes={[
              { cle: 'numero', titre: t('receptions.numero'), rendu: (r) => <span className="code">{r.numero}</span> },
              { cle: 'date', titre: t('receptions.date'), rendu: (r) => formatDate(r.dateReception) },
              { cle: 'fournisseur', titre: t('receptions.fournisseur'), rendu: (r) => <strong>{r.fournisseurNom}</strong> },
              {
                cle: 'bon',
                titre: t('receptions.bon'),
                rendu: (r) =>
                  r.bonDemandeNumero ? <span className="code">{r.bonDemandeNumero}</span> : <span className="muet">{t('receptions.sansBon')}</span>,
              },
              { cle: 'bl', titre: t('receptions.numeroBl'), rendu: (r) => r.numeroBl ?? '' },
              { cle: 'lignes', titre: t('receptions.lignes'), alignement: 'end', rendu: (r) => formatNombre(r.nombreLignes) },
              { cle: 'valeur', titre: t('receptions.valeur'), alignement: 'end', rendu: (r) => formatMontant(r.valeurTotale) },
            ]}
          />
          <Pagination page={page} total={receptions.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}
