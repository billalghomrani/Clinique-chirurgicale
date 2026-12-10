import { useTranslation } from 'react-i18next'
import { formatDateHeure } from '../../format'
import type { DemandeDto } from './api'

type Etape = { cle: string; date: string | null; par?: string | null }

/** Étapes à afficher : celles qui ont eu lieu, puis celles qui restent quand la demande suit encore son cours. */
function etapes(d: DemandeDto): Etape[] {
  const toutes: Etape[] = [
    { cle: 'creee', date: d.creeLe, par: d.creePar },
    { cle: 'envoyee', date: d.envoyeeLe },
    { cle: 'validee', date: d.valideeLe, par: d.valideePar },
    { cle: 'expediee', date: d.expedieeLe, par: d.expedieePar },
    { cle: 'recue', date: d.recueLe, par: d.recuePar },
  ]
  // « Clôturée » n'existe que pour une réception avec écart.
  if (d.statut === 'RECUE_ECART' || d.clotureeLe) toutes.push({ cle: 'cloturee', date: d.clotureeLe })
  const arretee = d.statut === 'REFUSEE' || d.statut === 'ANNULEE'
  return arretee ? toutes.filter((e) => e.date) : toutes
}

/** En-tête d'une demande : pharmacie, note, et son parcours étape par étape (qui, quand). */
export default function ResumeDemande({ demande: d }: { demande: DemandeDto }) {
  const { t } = useTranslation()
  return (
    <section className="panneau" aria-labelledby="demande-resume">
      <h2 id="demande-resume" className="visually-hidden">
        {t('demandes.resume')}
      </h2>
      <dl className="fiche">
        <div>
          <dt>{t('demandes.pharmacie')}</dt>
          <dd>{d.emplacementNom}</dd>
        </div>
        <div className="demande-note">
          <dt>{t('demandes.note')}</dt>
          <dd>{d.note ?? <span className="muet">—</span>}</dd>
        </div>
      </dl>
      <ol className="demande-historique" aria-label={t('demandes.historique')}>
        {etapes(d).map((e) => (
          <li key={e.cle} className={e.date ? 'etape-faite' : 'etape-a-venir'}>
            <span className="etape-nom">{t(`demandes.etapes.${e.cle}`)}</span>
            {e.date ? (
              <>
                {/* Ligne gardée même vide : les dates restent alignées d'une étape à l'autre. */}
                <span className="etape-par">{e.par}</span>
                <span className="etape-date">{formatDateHeure(e.date)}</span>
              </>
            ) : (
              <span className="etape-date">{t('demandes.etapeAVenir')}</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
