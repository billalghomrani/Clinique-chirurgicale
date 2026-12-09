import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatNombre } from '../../format'
import { STATUTS_BON, useBons, type BonResumeDto, type StatutBon } from './api'
import StatutBonBadge from './StatutBon'
import './achats.css'

const TAILLE = 20

export default function BonsPage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const [statut, setStatut] = useState<StatutBon | ''>('')
  const [recherche, setRecherche] = useState('')
  const [page, setPage] = useState(0)
  const q = useDebounce(recherche.trim())
  const bons = useBons({ statuts: statut ? [statut] : undefined, q: q || undefined, page, size: TAILLE })
  const filtre = statut !== '' || q !== ''

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('achats.titre')}</h1>
          <p>{t('achats.intro')}</p>
        </div>
        {aRole('PHARMACIEN') && (
          <Link className="btn btn-primary" to="/achats/nouveau">
            <Icone nom="plus" />
            {t('achats.nouveau')}
          </Link>
        )}
      </div>
      <div className="barre-filtres">
        <Field label={t('achats.statut')}>
          <select
            value={statut}
            onChange={(e) => {
              setStatut(e.target.value as StatutBon | '')
              setPage(0)
            }}
          >
            <option value="">{t('achats.tousStatuts')}</option>
            {STATUTS_BON.map((s) => (
              <option key={s} value={s}>
                {t(`achats.statuts.${s}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('commun.rechercher')}>
          <input
            type="search"
            value={recherche}
            onChange={(e) => {
              setRecherche(e.target.value)
              setPage(0)
            }}
            placeholder={t('achats.rechercheNumero')}
          />
        </Field>
      </div>
      {bons.isError && <p className="message-erreur">{message(bons.error)}</p>}
      {bons.data && (
        <>
          <DataTable<BonResumeDto>
            legende={t('achats.titre')}
            lignes={bons.data.content}
            cleLigne={(b) => b.id}
            onLigne={(b) => navigate(`/achats/${b.id}`)}
            vide={
              filtre ? (
                <EmptyState titre={t('achats.aucunResultat')} />
              ) : (
                <EmptyState titre={t('achats.vide')} texte={t('achats.videTexte')} />
              )
            }
            colonnes={[
              { cle: 'numero', titre: t('achats.numero'), rendu: (b) => <strong className="code">{b.numero}</strong> },
              { cle: 'date', titre: t('achats.date'), rendu: (b) => formatDate(b.dateBon) },
              {
                cle: 'fournisseur',
                titre: t('achats.fournisseur'),
                rendu: (b) => b.fournisseurNom ?? <span className="muet">—</span>,
              },
              { cle: 'statut', titre: t('achats.statut'), rendu: (b) => <StatutBonBadge statut={b.statut} /> },
              { cle: 'lignes', titre: t('achats.lignes'), alignement: 'end', rendu: (b) => formatNombre(b.nombreLignes) },
              {
                cle: 'envoi',
                titre: t('achats.envoyeLe'),
                rendu: (b) => (b.dateEnvoi ? formatDate(b.dateEnvoi) : <span className="muet">—</span>),
              },
            ]}
          />
          <Pagination page={page} total={bons.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}
