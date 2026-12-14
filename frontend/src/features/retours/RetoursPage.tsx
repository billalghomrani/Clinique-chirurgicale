import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure, formatMontant, formatNombre } from '../../format'
import { useEmplacements } from '../parametres/api'
import { useRetours, type FiltreRetours, type RetourResumeDto, type StatutRetour } from './api'
import '../sorties/sorties.css'

const TAILLE = 20

/**
 * Retours vers la pharmacie centrale. La pharmacie satellite voit les siens et en envoie de nouveaux ;
 * la centrale voit ceux de toutes les pharmacies, ceux qui attendent sa décision en tête.
 */
export default function RetoursPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const { aRole } = useAuth()
  const satellite = aRole('SATELLITE')
  const base = satellite ? '/retours' : '/retours-pharmacies'
  const [emplacementId, setEmplacementId] = useState('')
  const [statut, setStatut] = useState<StatutRetour | ''>('')
  const [du, setDu] = useState('')
  const [au, setAu] = useState('')
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const [page, setPage] = useState(0)
  const filtre: FiltreRetours = {
    emplacementId: !satellite && emplacementId ? Number(emplacementId) : undefined,
    statut: statut || undefined,
    du: du || undefined,
    au: au || undefined,
    q: q || undefined,
  }
  const retours = useRetours(filtre, page, TAILLE)
  const filtreActif = Boolean(emplacementId || statut || du || au || q)
  const changer = (f: () => void) => {
    f()
    setPage(0)
  }

  const colonnes = [
    { cle: 'numero', titre: t('retours.numero'), rendu: (r: RetourResumeDto) => <span className="code">{r.numero}</span> },
    { cle: 'date', titre: t('retours.date'), rendu: (r: RetourResumeDto) => formatDateHeure(r.date) },
    ...(satellite ? [] : [{ cle: 'pharmacie', titre: t('retours.pharmacie'), rendu: (r: RetourResumeDto) => r.pharmacie }]),
    { cle: 'creePar', titre: t('retours.envoyePar'), rendu: (r: RetourResumeDto) => r.creePar },
    { cle: 'lignes', titre: t('retours.lots'), alignement: 'end' as const, rendu: (r: RetourResumeDto) => r.nombreLignes },
    { cle: 'quantite', titre: t('retours.quantite'), alignement: 'end' as const, rendu: (r: RetourResumeDto) => formatNombre(r.quantite) },
    { cle: 'valeur', titre: t('retours.valeur'), alignement: 'end' as const, rendu: (r: RetourResumeDto) => formatMontant(r.valeur) },
    {
      cle: 'statut',
      titre: t('retours.statut'),
      rendu: (r: RetourResumeDto) =>
        r.statut === 'ENVOYE' ? (
          <Badge ton="alerte">{t(satellite ? 'retours.statuts.ENVOYE' : 'retours.statuts.aDecider')}</Badge>
        ) : (
          <Badge ton="succes">{t('retours.statuts.TRAITE')}</Badge>
        ),
    },
  ]

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{satellite ? t('retours.titre') : t('retours.titreCentral')}</h1>
          <p>{satellite ? t('retours.intro') : t('retours.introCentral')}</p>
        </div>
        {satellite && (
          <Link className="btn btn-primary" to="/retours/nouveau">
            <Icone nom="plus" />
            {t('retours.nouveau')}
          </Link>
        )}
      </div>

      <div className="barre-filtres">
        {!satellite && <FiltrePharmacie valeur={emplacementId} onChange={(v) => changer(() => setEmplacementId(v))} />}
        <Field label={t('retours.filtres.statut')}>
          <select value={statut} onChange={(e) => changer(() => setStatut(e.target.value as StatutRetour | ''))}>
            <option value="">{t('retours.filtres.tous')}</option>
            <option value="ENVOYE">{t(satellite ? 'retours.statuts.ENVOYE' : 'retours.statuts.aDecider')}</option>
            <option value="TRAITE">{t('retours.statuts.TRAITE')}</option>
          </select>
        </Field>
        <Field label={t('retours.filtres.du')}>
          <input type="date" value={du} onChange={(e) => changer(() => setDu(e.target.value))} />
        </Field>
        <Field label={t('retours.filtres.au')}>
          <input type="date" value={au} onChange={(e) => changer(() => setAu(e.target.value))} />
        </Field>
        <Field label={t('retours.filtres.recherche')} hint={t('retours.filtres.rechercheAide')} className="filtre-recherche">
          <input type="search" value={recherche} onChange={(e) => changer(() => setRecherche(e.target.value))} />
        </Field>
        {filtreActif && (
          <button
            type="button"
            className="btn btn-ghost btn-petit"
            onClick={() =>
              changer(() => {
                setEmplacementId('')
                setStatut('')
                setDu('')
                setAu('')
                setRecherche('')
              })
            }
          >
            {t('retours.filtres.effacer')}
          </button>
        )}
      </div>

      {retours.isPending && <p role="status">{t('commun.chargement')}</p>}
      {retours.isError && <p className="message-erreur">{message(retours.error)}</p>}
      {retours.data && (
        <>
          <DataTable
            colonnes={colonnes}
            lignes={retours.data.content}
            cleLigne={(r) => r.id}
            onLigne={(r) => navigate(`${base}/${r.id}`)}
            legende={satellite ? t('retours.titre') : t('retours.titreCentral')}
            vide={
              <EmptyState
                titre={filtreActif ? t('retours.aucunResultat') : t('retours.vide')}
                texte={filtreActif ? undefined : t(satellite ? 'retours.videTexte' : 'retours.videTexteCentral')}
              />
            }
          />
          <Pagination page={page} total={retours.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}

/** Filtre par pharmacie satellite, pour la centrale seulement (la liste des emplacements lui est réservée). */
function FiltrePharmacie({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
  const { t } = useTranslation()
  const emplacements = useEmplacements()
  return (
    <Field label={t('retours.filtres.pharmacie')}>
      <select value={valeur} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('retours.filtres.toutes')}</option>
        {emplacements.data
          ?.filter((e) => e.type === 'SATELLITE')
          .map((e) => (
            <option key={e.id} value={e.id}>
              {e.nom}
            </option>
          ))}
      </select>
    </Field>
  )
}
