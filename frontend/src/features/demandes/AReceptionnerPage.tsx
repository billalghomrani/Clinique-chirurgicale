import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import Badge from '../../components/Badge'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure, formatNombre } from '../../format'
import { useDemandes, type DemandeResumeDto } from './api'
import './demandes.css'

const TAILLE = 20

/** Envois de la pharmacie centrale arrivés ou en route, à vérifier et confirmer par la pharmacie du bloc. */
export default function AReceptionnerPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const [page, setPage] = useState(0)
  const envois = useDemandes({ statuts: ['EXPEDIEE'], page, size: TAILLE })

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('aReceptionner.titre')}</h1>
          <p>{t('aReceptionner.intro')}</p>
        </div>
      </div>
      {envois.isPending && <p role="status">{t('commun.chargement')}</p>}
      {envois.isError && <p className="message-erreur">{message(envois.error)}</p>}
      {envois.data && (
        <>
          <DataTable<DemandeResumeDto>
            legende={t('aReceptionner.titre')}
            lignes={envois.data.content}
            cleLigne={(d) => d.id}
            onLigne={(d) => navigate(`/a-receptionner/${d.id}`)}
            vide={<EmptyState titre={t('aReceptionner.vide')} texte={t('aReceptionner.videTexte')} />}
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
              { cle: 'expedieeLe', titre: t('aReceptionner.expedieeLe'), rendu: (d) => (d.expedieeLe ? formatDateHeure(d.expedieeLe) : '') },
              { cle: 'lignes', titre: t('demandes.lignes'), alignement: 'end', rendu: (d) => formatNombre(d.nombreLignes) },
            ]}
          />
          <Pagination page={page} total={envois.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}
