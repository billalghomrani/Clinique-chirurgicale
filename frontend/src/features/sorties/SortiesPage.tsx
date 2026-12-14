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
import { TYPES_DEMANDEUR, useSorties, useTotauxSorties, type DemandeurType, type FiltreSorties, type SortieResumeDto } from './api'
import '../demandes/demandes.css'
import './sorties.css'

const TAILLE = 20

/**
 * Liste des sorties. La pharmacie satellite voit les siennes et en crée de nouvelles ; la centrale voit
 * celles de toutes les pharmacies, avec les totaux par personne.
 */
export default function SortiesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const { aRole } = useAuth()
  const satellite = aRole('SATELLITE')
  const base = satellite ? '/sorties' : '/sorties-pharmacies'
  const emplacements = useEmplacements()
  const [onglet, setOnglet] = useState<'liste' | 'totaux'>('liste')
  const [emplacementId, setEmplacementId] = useState('')
  const [type, setType] = useState<DemandeurType | ''>('')
  const [du, setDu] = useState('')
  const [au, setAu] = useState('')
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const [page, setPage] = useState(0)
  const filtre: FiltreSorties = {
    emplacementId: !satellite && emplacementId ? Number(emplacementId) : undefined,
    demandeurType: type || undefined,
    du: du || undefined,
    au: au || undefined,
    q: q || undefined,
  }
  const sorties = useSorties(filtre, page, TAILLE)
  const totaux = useTotauxSorties(filtre, onglet === 'totaux')
  const filtreActif = Boolean(emplacementId || type || du || au || q)

  const changer = (f: () => void) => {
    f()
    setPage(0)
  }

  const colonnes = [
    { cle: 'numero', titre: t('sorties.numero'), rendu: (s: SortieResumeDto) => <span className="code">{s.numero}</span> },
    { cle: 'date', titre: t('sorties.date'), rendu: (s: SortieResumeDto) => formatDateHeure(s.date) },
    ...(satellite ? [] : [{ cle: 'pharmacie', titre: t('sorties.pharmacie'), rendu: (s: SortieResumeDto) => s.pharmacie }]),
    {
      cle: 'remisA',
      titre: t('sorties.remisA'),
      rendu: (s: SortieResumeDto) => (
        <div className="cellule-produit">
          <strong>{s.demandeurNom}</strong>
          <span>{t(`sorties.type.${s.demandeurType}`)}</span>
        </div>
      ),
    },
    {
      cle: 'patient',
      titre: t('sorties.patient'),
      rendu: (s: SortieResumeDto) =>
        s.demandeurType === 'PATIENT' ? '' : [s.patientNom, s.numeroDossier].filter(Boolean).join(' · '),
    },
    { cle: 'produits', titre: t('sorties.produits'), alignement: 'end' as const, rendu: (s: SortieResumeDto) => s.nombreProduits },
    {
      cle: 'remis',
      titre: t('sorties.remis'),
      alignement: 'end' as const,
      rendu: (s: SortieResumeDto) => (
        <>
          {formatNombre(s.quantiteRemise)}
          {s.quantiteRetournee > 0 && <span className="sous-texte">{t('sorties.retourne')} : {formatNombre(s.quantiteRetournee)}</span>}
        </>
      ),
    },
    {
      cle: 'etat',
      titre: <span className="visually-hidden">{t('commun.statut')}</span>,
      rendu: (s: SortieResumeDto) => (s.incomplete ? <Badge ton="alerte">{t('sorties.incomplete')}</Badge> : null),
    },
  ]

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{satellite ? t('sorties.titre') : t('sorties.titreCentral')}</h1>
          <p>{satellite ? t('sorties.intro') : t('sorties.introCentral')}</p>
        </div>
        {satellite && (
          <Link className="btn btn-primary" to="/sorties/nouvelle">
            <Icone nom="plus" />
            {t('sorties.nouvelle')}
          </Link>
        )}
      </div>

      <div className="barre-filtres">
        {!satellite && (
          <Field label={t('sorties.filtres.pharmacie')}>
            <select value={emplacementId} onChange={(e) => changer(() => setEmplacementId(e.target.value))}>
              <option value="">{t('sorties.filtres.toutes')}</option>
              {emplacements.data
                ?.filter((e) => e.type === 'SATELLITE')
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nom}
                  </option>
                ))}
            </select>
          </Field>
        )}
        <Field label={t('sorties.filtres.type')}>
          <select value={type} onChange={(e) => changer(() => setType(e.target.value as DemandeurType | ''))}>
            <option value="">{t('sorties.filtres.tous')}</option>
            {TYPES_DEMANDEUR.map((x) => (
              <option key={x} value={x}>
                {t(`sorties.type.${x}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('sorties.filtres.du')}>
          <input type="date" value={du} onChange={(e) => changer(() => setDu(e.target.value))} />
        </Field>
        <Field label={t('sorties.filtres.au')}>
          <input type="date" value={au} onChange={(e) => changer(() => setAu(e.target.value))} />
        </Field>
        <Field label={t('sorties.filtres.recherche')} hint={t('sorties.filtres.rechercheAide')} className="filtre-recherche">
          <input type="search" value={recherche} onChange={(e) => changer(() => setRecherche(e.target.value))} />
        </Field>
        {filtreActif && (
          <button
            type="button"
            className="btn btn-ghost btn-petit"
            onClick={() =>
              changer(() => {
                setEmplacementId('')
                setType('')
                setDu('')
                setAu('')
                setRecherche('')
              })
            }
          >
            {t('sorties.filtres.effacer')}
          </button>
        )}
      </div>

      <div className="onglets" role="tablist">
        {(['liste', 'totaux'] as const).map((o) => (
          <button key={o} type="button" role="tab" className="onglet" aria-selected={onglet === o} onClick={() => setOnglet(o)}>
            {t(`sorties.onglets.${o}`)}
          </button>
        ))}
      </div>

      {onglet === 'liste' && (
        <>
          {sorties.isPending && <p role="status">{t('commun.chargement')}</p>}
          {sorties.isError && <p className="message-erreur">{message(sorties.error)}</p>}
          {sorties.data && (
            <>
              <DataTable
                colonnes={colonnes}
                lignes={sorties.data.content}
                cleLigne={(s) => s.id}
                onLigne={(s) => navigate(`${base}/${s.id}`)}
                legende={t('sorties.titre')}
                vide={
                  <EmptyState
                    titre={filtreActif ? t('sorties.aucunResultat') : t('sorties.vide')}
                    texte={filtreActif ? undefined : t('sorties.videTexte')}
                  />
                }
              />
              <Pagination page={page} total={sorties.data.total} size={TAILLE} onPage={setPage} />
            </>
          )}
        </>
      )}

      {onglet === 'totaux' && (
        <section className="panneau" aria-labelledby="totaux-titre">
          <h2 id="totaux-titre" className="panneau-titre">
            {t('sorties.totaux.titre')}
          </h2>
          <p className="muet">{t('sorties.totaux.intro')}</p>
          {totaux.isPending && <p role="status">{t('commun.chargement')}</p>}
          {totaux.isError && <p className="message-erreur">{message(totaux.error)}</p>}
          {totaux.data && (
            <DataTable
              colonnes={[
                {
                  cle: 'personne',
                  titre: t('sorties.totaux.personne'),
                  rendu: (x) => (
                    <div className="cellule-produit">
                      <strong>{x.demandeurNom}</strong>
                      <span>{t(`sorties.type.${x.demandeurType}`)}</span>
                    </div>
                  ),
                },
                { cle: 'nombre', titre: t('sorties.totaux.nombre'), alignement: 'end', rendu: (x) => formatNombre(x.nombreSorties) },
                { cle: 'quantite', titre: t('sorties.totaux.quantite'), alignement: 'end', rendu: (x) => formatNombre(x.quantiteNette) },
                { cle: 'valeur', titre: t('sorties.totaux.valeur'), alignement: 'end', rendu: (x) => formatMontant(x.valeurNette) },
              ]}
              lignes={totaux.data}
              cleLigne={(x) => `${x.demandeurType}-${x.demandeurNom}`}
              legende={t('sorties.totaux.titre')}
              vide={<EmptyState titre={t('sorties.totaux.vide')} />}
            />
          )}
        </section>
      )}
    </>
  )
}
