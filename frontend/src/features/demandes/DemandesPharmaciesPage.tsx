import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import Badge from '../../components/Badge'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure, formatNombre } from '../../format'
import { useEmplacements } from '../parametres/api'
import { useDemandes, type DemandeResumeDto } from './api'
import StatutDemande from './StatutDemande'
import './demandes.css'

const TAILLE = 20

/** Demandes reçues des pharmacies satellites : à traiter (urgentes d'abord, puis les plus anciennes) ou toutes. */
export default function DemandesPharmaciesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const emplacements = useEmplacements()
  const [aTraiter, setATraiter] = useState(true)
  const [emplacementId, setEmplacementId] = useState('')
  const [page, setPage] = useState(0)
  const demandes = useDemandes({
    aTraiter: aTraiter || undefined,
    emplacementId: !aTraiter && emplacementId ? Number(emplacementId) : undefined,
    page,
    size: TAILLE,
  })
  const pharmacies = (emplacements.data ?? []).filter((e) => e.type === 'SATELLITE')

  function onglet(valeur: boolean) {
    setATraiter(valeur)
    setPage(0)
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('demandesPharmacies.titre')}</h1>
          <p>{t('demandesPharmacies.intro')}</p>
        </div>
      </div>
      <div className="barre-filtres">
        <div className="bascule" role="group" aria-label={t('demandesPharmacies.affichage')}>
          <button type="button" aria-pressed={aTraiter} onClick={() => onglet(true)}>
            {t('demandesPharmacies.aTraiter')}
          </button>
          <button type="button" aria-pressed={!aTraiter} onClick={() => onglet(false)}>
            {t('demandesPharmacies.toutes')}
          </button>
        </div>
        {!aTraiter && (
          <Field label={t('demandes.pharmacie')}>
            <select
              value={emplacementId}
              onChange={(e) => {
                setEmplacementId(e.target.value)
                setPage(0)
              }}
            >
              <option value="">{t('demandesPharmacies.toutesPharmacies')}</option>
              {pharmacies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nom}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {demandes.isPending && <p role="status">{t('commun.chargement')}</p>}
      {demandes.isError && <p className="message-erreur">{message(demandes.error)}</p>}
      {demandes.data && (
        <>
          <DataTable<DemandeResumeDto>
            legende={t('demandesPharmacies.titre')}
            lignes={demandes.data.content}
            cleLigne={(d) => d.id}
            onLigne={(d) => navigate(`/demandes-pharmacies/${d.id}`)}
            vide={
              <EmptyState
                titre={aTraiter ? t('demandesPharmacies.videATraiter') : t('demandesPharmacies.vide')}
                texte={aTraiter ? t('demandesPharmacies.videATraiterTexte') : undefined}
              />
            }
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
              { cle: 'pharmacie', titre: t('demandes.pharmacie'), rendu: (d) => d.emplacementNom },
              {
                cle: 'envoyeeLe',
                titre: t('demandesPharmacies.envoyeeLe'),
                rendu: (d) => (d.envoyeeLe ? formatDateHeure(d.envoyeeLe) : <span className="muet">—</span>),
              },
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
