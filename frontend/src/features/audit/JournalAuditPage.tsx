import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure } from '../../format'
import { lienObjet, tonAction, useJournalAudit, useValeursAudit, type LigneAuditDto } from './api'
import './audit.css'

const TAILLE = 50
const LONGUEUR_COURTE = 160

/**
 * Journal d'audit (cahier des charges §12) : qui a créé, modifié, validé ou refusé quoi, et quand. En lecture
 * seule : une ligne du journal ne peut être ni modifiée ni supprimée.
 */
export default function JournalAuditPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const valeurs = useValeursAudit()
  const [entite, setEntite] = useState('')
  const [action, setAction] = useState('')
  const [utilisateurId, setUtilisateurId] = useState('')
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const [du, setDu] = useState('')
  const [au, setAu] = useState('')
  const [page, setPage] = useState(0)
  const journal = useJournalAudit(
    {
      entite: entite || undefined,
      action: action || undefined,
      utilisateurId: utilisateurId ? Number(utilisateurId) : undefined,
      q: q || undefined,
      du: du || undefined,
      au: au || undefined,
    },
    page,
    TAILLE,
  )
  const filtre = Boolean(entite || action || utilisateurId || recherche || du || au)
  const libelleAction = (a: string) => t(`audit.actions.${a}`, { defaultValue: a })
  const libelleEntite = (e: string) => t(`audit.entites.${e}`, { defaultValue: e })

  function changer(maj: () => void) {
    maj()
    setPage(0)
  }

  function effacer() {
    setEntite('')
    setAction('')
    setUtilisateurId('')
    setRecherche('')
    setDu('')
    setAu('')
    setPage(0)
  }

  const colonnes = [
    {
      cle: 'date',
      titre: t('audit.date'),
      rendu: (l: LigneAuditDto) => <span className="audit-date">{formatDateHeure(l.date)}</span>,
    },
    { cle: 'utilisateur', titre: t('audit.utilisateur'), rendu: (l: LigneAuditDto) => l.utilisateur },
    {
      cle: 'action',
      titre: t('audit.action'),
      rendu: (l: LigneAuditDto) => <Badge ton={tonAction(l.action)}>{libelleAction(l.action)}</Badge>,
    },
    {
      cle: 'objet',
      titre: t('audit.objet'),
      rendu: (l: LigneAuditDto) => {
        const lien = lienObjet(l)
        return (
          <div className="audit-objet">
            <span className="sous-texte">{libelleEntite(l.entite)}</span>
            {l.reference && (lien ? <Link to={lien}>{l.reference}</Link> : <strong>{l.reference}</strong>)}
          </div>
        )
      },
    },
    { cle: 'details', titre: t('audit.details'), rendu: (l: LigneAuditDto) => <Details texte={l.details} /> },
  ]

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('audit.titre')}</h1>
          <p>{t('audit.intro')}</p>
        </div>
      </div>

      <div className="barre-filtres">
        <Field label={t('commun.rechercher')} className="filtre-recherche">
          <input
            type="search"
            value={recherche}
            onChange={(e) => changer(() => setRecherche(e.target.value))}
            placeholder={t('audit.rechercheAide')}
          />
        </Field>
        <Field label={t('audit.objet')}>
          <select value={entite} onChange={(e) => changer(() => setEntite(e.target.value))}>
            <option value="">{t('commun.tous')}</option>
            {(valeurs.data?.entites ?? []).map((x) => (
              <option key={x} value={x}>
                {libelleEntite(x)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('audit.action')}>
          <select value={action} onChange={(e) => changer(() => setAction(e.target.value))}>
            <option value="">{t('audit.toutesActions')}</option>
            {(valeurs.data?.actions ?? []).map((x) => (
              <option key={x} value={x}>
                {libelleAction(x)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('audit.utilisateur')}>
          <select value={utilisateurId} onChange={(e) => changer(() => setUtilisateurId(e.target.value))}>
            <option value="">{t('commun.tous')}</option>
            {(valeurs.data?.utilisateurs ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.nom}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('audit.du')}>
          <input type="date" value={du} max={au || undefined} onChange={(e) => changer(() => setDu(e.target.value))} />
        </Field>
        <Field label={t('audit.au')}>
          <input type="date" value={au} min={du || undefined} onChange={(e) => changer(() => setAu(e.target.value))} />
        </Field>
        {filtre && (
          <Button variant="ghost" onClick={effacer}>
            {t('audit.effacer')}
          </Button>
        )}
      </div>

      {journal.isPending && <p role="status">{t('commun.chargement')}</p>}
      {journal.isError && <p className="message-erreur">{message(journal.error)}</p>}
      {journal.data && (
        <>
          <p className="sous-texte audit-total" role="status">
            {t('audit.total', { count: journal.data.total })}
          </p>
          <DataTable
            legende={t('audit.titre')}
            colonnes={colonnes}
            lignes={journal.data.content}
            cleLigne={(l) => l.id}
            vide={<EmptyState titre={filtre ? t('audit.videFiltre') : t('audit.vide')} />}
          />
          <Pagination page={page} total={journal.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}

/** Le détail d'une ligne : « Avant / Après » sur deux lignes, un texte long replié. */
function Details({ texte }: { texte: string | null }) {
  const { t } = useTranslation()
  if (!texte) return <span className="sous-texte">—</span>
  const comparaison = /^Avant : ([\s\S]*)\nAprès : ([\s\S]*)$/.exec(texte)
  if (comparaison) {
    return (
      <dl className="audit-comparaison">
        <dt>{t('audit.avant')}</dt>
        <dd>{comparaison[1]}</dd>
        <dt>{t('audit.apres')}</dt>
        <dd>{comparaison[2]}</dd>
      </dl>
    )
  }
  if (texte.length <= LONGUEUR_COURTE) return <span className="audit-details">{texte}</span>
  return (
    <details className="audit-details">
      <summary>{texte.slice(0, LONGUEUR_COURTE).trimEnd()}…</summary>
      {texte}
    </details>
  )
}
