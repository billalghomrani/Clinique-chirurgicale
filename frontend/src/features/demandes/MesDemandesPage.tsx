import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import Badge from '../../components/Badge'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Icone from '../../components/Icone'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure, formatNombre } from '../../format'
import { useDemandes, type DemandeResumeDto } from './api'
import StatutDemande from './StatutDemande'
import './demandes.css'

const TAILLE = 20

/** Demandes de la pharmacie satellite à la pharmacie centrale, les plus récentes en premier. */
export default function MesDemandesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const [page, setPage] = useState(0)
  const demandes = useDemandes({ page, size: TAILLE })
  const nouvelle = (
    <Link className="btn btn-primary" to="/demandes/nouvelle">
      <Icone nom="plus" />
      {t('demandes.nouvelle')}
    </Link>
  )

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('demandes.titre')}</h1>
          <p>{t('demandes.intro')}</p>
        </div>
        {nouvelle}
      </div>
      {demandes.isPending && <p role="status">{t('commun.chargement')}</p>}
      {demandes.isError && <p className="message-erreur">{message(demandes.error)}</p>}
      {demandes.data && (
        <>
          <DataTable<DemandeResumeDto>
            legende={t('demandes.titre')}
            lignes={demandes.data.content}
            cleLigne={(d) => d.id}
            onLigne={(d) => navigate(`/demandes/${d.id}`)}
            vide={<EmptyState titre={t('demandes.vide')} texte={t('demandes.videTexte')} action={nouvelle} />}
            colonnes={[
              {
                cle: 'numero',
                titre: t('demandes.numero'),
                rendu: (d) => (
                  <span className="demande-numero">
                    <span className="code">{d.numero}</span>
                    {d.urgent && <Badge ton="danger">{t('demandes.urgent')}</Badge>}
                  </span>
                ),
              },
              { cle: 'creeLe', titre: t('demandes.creeeLe'), rendu: (d) => formatDateHeure(d.creeLe) },
              { cle: 'statut', titre: t('demandes.statut'), rendu: (d) => <StatutDemande statut={d.statut} /> },
              { cle: 'lignes', titre: t('demandes.lignes'), alignement: 'end', rendu: (d) => formatNombre(d.nombreLignes) },
            ]}
          />
          <Pagination page={page} total={demandes.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}
