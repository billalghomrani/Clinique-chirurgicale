import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatDateHeure, formatNombre } from '../../format'
import { useEmplacements } from '../parametres/api'
import { TON_ALERTE, TYPES_ALERTE, type TypeAlerte } from '../tableau-de-bord/api'
import { useAlertes, type AlerteDto } from './api'
import '../tableau-de-bord/tableau.css'

const TON_GRAVITE = { CRITIQUE: 'danger', ATTENTION: 'alerte', INFO: 'info' } as const

/** Lien vers ce qui a déclenché l'alerte : demande, inventaire, quarantaine ou fiche du produit. */
function lienAlerte(a: AlerteDto, satellite: boolean): string | null {
  if (a.documentType === 'DEMANDE' && a.documentId != null) {
    if (!satellite) return `/demandes-pharmacies/${a.documentId}`
    return a.type === 'TRANSFERT_NON_RECEPTIONNE' ? `/a-receptionner/${a.documentId}` : `/demandes/${a.documentId}`
  }
  if (a.documentType === 'INVENTAIRE' && a.documentId != null) return `/inventaires/${a.documentId}`
  if (a.documentType === 'QUARANTAINE' && !satellite) return '/quarantaine'
  if (a.produitId != null && !satellite) return `/stock/produits/${a.produitId}`
  return null
}

/**
 * Alertes (cahier des charges §11) : ruptures, stocks sous le seuil, lots périmés ou proches de la péremption,
 * demandes nouvelles, transferts non réceptionnés, écarts d'inventaire et stock bloqué, avec un lien pour agir.
 */
export default function AlertesPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const { aRole } = useAuth()
  const satellite = aRole('SATELLITE')
  const [recherche, setRecherche] = useSearchParams()
  const typeParam = recherche.get('type')
  const type = TYPES_ALERTE.includes(typeParam as TypeAlerte) ? (typeParam as TypeAlerte) : undefined
  const emplacementId = recherche.get('pharmacie') ?? ''
  const alertes = useAlertes({ type, emplacementId: !satellite && emplacementId ? Number(emplacementId) : undefined })
  const emplacements = useEmplacements(!satellite)
  const pharmacies = (emplacements.data ?? []).filter((e) => e.actif && (e.type === 'CENTRAL' || e.type === 'SATELLITE'))
  const types = TYPES_ALERTE.filter((ty) => !(satellite && (ty === 'NOUVELLE_DEMANDE' || ty === 'STOCK_BLOQUE')))
  const compteurs = alertes.data?.compteurs ?? {}
  const total = types.reduce((s, ty) => s + (compteurs[ty] ?? 0), 0)

  function changer(cle: string, valeur: string | undefined) {
    const suivant = new URLSearchParams(recherche)
    if (valeur) suivant.set(cle, valeur)
    else suivant.delete(cle)
    setRecherche(suivant, { replace: true })
  }

  const colonnes = [
    {
      cle: 'type',
      titre: t('alertes.type'),
      rendu: (a: AlerteDto) => <Badge ton={TON_GRAVITE[a.gravite]}>{t(`alertes.types.${a.type}`)}</Badge>,
    },
    {
      cle: 'objet',
      titre: t('alertes.objet'),
      rendu: (a: AlerteDto) => {
        const lien = lienAlerte(a, satellite)
        const titre = a.produitNom ?? a.reference ?? '—'
        return (
          <div className="cellule-produit">
            <strong>{lien ? <Link to={lien}>{titre}</Link> : titre}</strong>
            <span>
              {a.produitCode && <span className="code">{a.produitCode}</span>}
              {a.lotNumero && ` · ${t('alertes.lot', { numero: a.lotNumero })}`}
              {a.produitNom && a.reference && ` · ${a.reference}`}
            </span>
          </div>
        )
      },
    },
    ...(satellite ? [] : [{ cle: 'pharmacie', titre: t('alertes.pharmacie'), rendu: (a: AlerteDto) => a.emplacement ?? '—' }]),
    { cle: 'detail', titre: t('alertes.detail'), rendu: (a: AlerteDto) => <Detail alerte={a} /> },
  ]

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('alertes.titre')}</h1>
          <p>{t('alertes.intro')}</p>
        </div>
      </div>

      <div className="barre-filtres">
        <div className="segments alertes-types" role="group" aria-label={t('alertes.type')}>
          <button type="button" className={!type ? 'segment actif' : 'segment'} aria-pressed={!type} onClick={() => changer('type', undefined)}>
            {t('alertes.toutes')} ({formatNombre(total)})
          </button>
          {types.map((ty) => (
            <button key={ty} type="button" className={type === ty ? 'segment actif' : 'segment'} aria-pressed={type === ty} onClick={() => changer('type', ty)}>
              {t(`alertes.types.${ty}`)} ({formatNombre(compteurs[ty] ?? 0)})
            </button>
          ))}
        </div>
        {!satellite && (
          <Field label={t('alertes.pharmacie')}>
            <select value={emplacementId} onChange={(e) => changer('pharmacie', e.target.value || undefined)}>
              <option value="">{t('tableau.toutes')}</option>
              {pharmacies.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nom}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {alertes.isError ? (
        <p className="message-erreur" role="alert">
          {message(alertes.error)}
        </p>
      ) : alertes.isPending ? (
        <p className="muet">{t('commun.chargement')}</p>
      ) : (
        <DataTable
          legende={t('alertes.titre')}
          colonnes={colonnes}
          lignes={alertes.data.alertes}
          cleLigne={(a) => `${a.type}-${a.emplacementId}-${a.produitId}-${a.lotId}-${a.documentId}`}
          vide={<EmptyState titre={t('alertes.vide')} texte={t('alertes.videTexte')} />}
        />
      )}
      <p className="sous-texte alertes-legende">
        <Badge ton={TON_ALERTE.RUPTURE}>{t('alertes.gravites.CRITIQUE')}</Badge> <Badge ton="alerte">{t('alertes.gravites.ATTENTION')}</Badge>{' '}
        <Badge ton="info">{t('alertes.gravites.INFO')}</Badge>
      </p>
    </>
  )
}

function Detail({ alerte: a }: { alerte: AlerteDto }) {
  const { t } = useTranslation()
  const unite = a.uniteBase ?? ''
  switch (a.type) {
    case 'RUPTURE':
    case 'STOCK_FAIBLE':
      return (
        <span>
          {t('alertes.details.stock', { quantite: formatNombre(a.quantite ?? 0), seuil: formatNombre(a.seuil ?? 0), unite })}
          {a.quantiteSuggeree != null && a.quantiteSuggeree > 0 && (
            <span className="sous-texte">{t('alertes.details.suggestion', { quantite: formatNombre(a.quantiteSuggeree), unite })}</span>
          )}
        </span>
      )
    case 'PERIME':
    case 'PEREMPTION_PROCHE':
      return (
        <span>
          {a.datePeremption && formatDate(a.datePeremption)}{' '}
          {a.jours != null && (a.jours < 0 ? t('alertes.details.perimeDepuis', { count: -a.jours }) : t('alertes.details.dans', { count: a.jours }))}
          <span className="sous-texte">{t('alertes.details.quantite', { quantite: formatNombre(a.quantite ?? 0), unite })}</span>
        </span>
      )
    case 'TRANSFERT_NON_RECEPTIONNE':
      return <span>{t('alertes.details.expedie', { count: a.jours ?? 0 })}</span>
    case 'ECART_INVENTAIRE':
      return <span>{t('alertes.details.ecarts', { count: a.quantite ?? 0, date: a.date ? formatDateHeure(a.date) : '' })}</span>
    case 'NOUVELLE_DEMANDE':
      return <span>{a.date ? t('alertes.details.recue', { date: formatDateHeure(a.date) }) : ''}</span>
    case 'STOCK_BLOQUE':
      return <span>{t('alertes.details.quantite', { quantite: formatNombre(a.quantite ?? 0), unite })}</span>
  }
}
