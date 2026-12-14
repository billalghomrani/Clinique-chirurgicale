import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { formatDate } from '../../format'
import { maximumRond, SERIES } from './echelles'

export type Barre = { cle: string | number; libelle: ReactNode; valeur: number; texte: string; detail?: ReactNode; lien?: string }

/**
 * Barres horizontales classées, une seule série : la longueur porte la valeur, écrite à côté en clair
 * (aucune information ne passe par la couleur seule).
 */
export function BarresHorizontales({ barres, titre }: { barres: Barre[]; titre: string }) {
  const max = Math.max(...barres.map((b) => b.valeur), 0)
  return (
    <ul className="barres" aria-label={titre}>
      {barres.map((b) => {
        const part = max > 0 ? (b.valeur / max) * 100 : 0
        return (
          <li key={b.cle} className="barre-ligne">
            <span className="barre-libelle">
              {b.lien ? <Link to={b.lien}>{b.libelle}</Link> : b.libelle}
              {b.detail && <span className="sous-texte">{b.detail}</span>}
            </span>
            <span className="barre-piste" aria-hidden="true">
              <span className="barre" style={{ inlineSize: `${Math.max(part, b.valeur > 0 ? 1 : 0)}%` }} />
            </span>
            <span className="barre-valeur">{b.texte}</span>
          </li>
        )
      })}
    </ul>
  )
}

export type Segment = { cle: string; libelle: string; valeur: number; texte: string }

/** Répartition d'un total en quelques parts (six au plus), avec légende chiffrée. */
export function BarreSegmentee({ segments, titre }: { segments: Segment[]; titre: string }) {
  const total = segments.reduce((s, x) => s + x.valeur, 0)
  return (
    <div className="segmentee">
      <div className="segmentee-barre" role="img" aria-label={titre}>
        {segments
          .filter((s) => s.valeur > 0)
          .map((s) => (
            <span
              key={s.cle}
              className="segmentee-part"
              title={`${s.libelle} : ${s.texte}`}
              style={{ flexGrow: total > 0 ? s.valeur / total : 0, background: SERIES[segments.indexOf(s) % SERIES.length] }}
            />
          ))}
      </div>
      <ul className="legende">
        {segments.map((s, i) => (
          <li key={s.cle}>
            <span className="legende-pastille" style={{ background: SERIES[i % SERIES.length] }} aria-hidden="true" />
            <span>{s.libelle}</span>
            <strong>{s.texte}</strong>
            {total > 0 && <span className="muet">{Math.round((s.valeur / total) * 100)} %</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export type Serie = { cle: string; libelle: string; valeurs: number[] }

const LARGEUR = 1000
const HAUTEUR = 240
const GRADUATIONS = 4

/**
 * Courbes sur un seul axe (mêmes unités pour toutes les séries), avec légende, repère au survol ou au clavier
 * (flèches gauche et droite) et tableau des valeurs à la demande.
 */
export function Courbes({
  dates,
  series,
  formater,
  formaterCourt,
  titre,
}: {
  dates: string[]
  series: Serie[]
  formater: (n: number) => string
  formaterCourt: (n: number) => string
  titre: string
}) {
  const { t } = useTranslation()
  const id = useId()
  const [actif, setActif] = useState<number | null>(null)
  const [tableau, setTableau] = useState(false)
  const n = dates.length
  const max = maximumRond(Math.max(0, ...series.flatMap((s) => s.valeurs)))
  const x = (i: number) => (n <= 1 ? LARGEUR / 2 : (i / (n - 1)) * LARGEUR)
  const y = (v: number) => HAUTEUR - (v / max) * HAUTEUR
  const pourcentX = (i: number) => (x(i) / LARGEUR) * 100
  const etiquettes = n <= 8 ? dates.map((_, i) => i) : [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1]

  function clavier(e: KeyboardEvent) {
    if (n === 0) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const pas = e.key === 'ArrowRight' ? 1 : -1
      setActif((a) => Math.min(n - 1, Math.max(0, (a ?? (pas > 0 ? -1 : n)) + pas)))
    } else if (e.key === 'Escape') {
      setActif(null)
    }
  }

  return (
    <div className="courbes">
      <div className="courbes-entete">
        <ul className="legende">
          {series.map((s, i) => (
            <li key={s.cle}>
              <span className="legende-trait" style={{ background: SERIES[i] }} aria-hidden="true" />
              <span>{s.libelle}</span>
            </li>
          ))}
        </ul>
        <button type="button" className="lien-bouton" aria-expanded={tableau} aria-controls={`${id}-tableau`} onClick={() => setTableau(!tableau)}>
          {tableau ? t('tableau.masquerTableau') : t('tableau.voirTableau')}
        </button>
      </div>

      <div
        className="courbes-zone"
        tabIndex={0}
        role="img"
        aria-label={`${titre}. ${t('tableau.aideCourbes')}`}
        onKeyDown={clavier}
        onMouseLeave={() => setActif(null)}
        onBlur={() => setActif(null)}
      >
        <div className="courbes-axe" aria-hidden="true">
          {Array.from({ length: GRADUATIONS + 1 }, (_, i) => (
            <span key={i} style={{ insetBlockStart: `${(i / GRADUATIONS) * 100}%` }}>
              {formaterCourt(max - (i * max) / GRADUATIONS)}
            </span>
          ))}
        </div>
        <div className="courbes-trace">
          <svg viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
            {Array.from({ length: GRADUATIONS + 1 }, (_, i) => (
              <line
                key={i}
                className="courbes-grille"
                x1={0}
                x2={LARGEUR}
                y1={(i / GRADUATIONS) * HAUTEUR}
                y2={(i / GRADUATIONS) * HAUTEUR}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {series.map((s, i) => (
              <polyline
                key={s.cle}
                fill="none"
                stroke={SERIES[i]}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                points={s.valeurs.map((v, j) => `${x(j)},${y(v)}`).join(' ')}
              />
            ))}
            {actif !== null && (
              <line className="courbes-repere" x1={x(actif)} x2={x(actif)} y1={0} y2={HAUTEUR} vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {actif !== null &&
            series.map((s, i) => (
              <span
                key={s.cle}
                className="courbes-point"
                aria-hidden="true"
                style={{
                  insetInlineStart: `${pourcentX(actif)}%`,
                  insetBlockStart: `${(y(s.valeurs[actif]) / HAUTEUR) * 100}%`,
                  background: SERIES[i],
                }}
              />
            ))}
          <div className="courbes-cibles" aria-hidden="true">
            {dates.map((d, i) => (
              <span key={d} onMouseEnter={() => setActif(i)} />
            ))}
          </div>
          {actif !== null && (
            <div
              className={actif > n / 2 ? 'courbes-bulle courbes-bulle-avant' : 'courbes-bulle'}
              style={{ insetInlineStart: `${pourcentX(actif)}%` }}
              role="status"
            >
              <strong>{formatDate(dates[actif])}</strong>
              {series.map((s, i) => (
                <span key={s.cle} className="courbes-bulle-ligne">
                  <span className="legende-trait" style={{ background: SERIES[i] }} aria-hidden="true" />
                  {s.libelle} : <strong>{formater(s.valeurs[actif])}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="courbes-dates" aria-hidden="true">
          {etiquettes.map((i) => (
            <span key={i} style={{ insetInlineStart: `${pourcentX(i)}%` }}>
              {formatDate(dates[i]).slice(0, 5)}
            </span>
          ))}
        </div>
      </div>

      {tableau && (
        <div className="table-conteneur courbes-tableau" id={`${id}-tableau`}>
          <table className="table">
            <caption className="visually-hidden">{titre}</caption>
            <thead>
              <tr>
                <th scope="col">{t('tableau.date')}</th>
                {series.map((s) => (
                  <th key={s.cle} scope="col" className="fin">
                    {s.libelle}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dates.map((d, i) => (
                <tr key={d}>
                  <th scope="row">{formatDate(d)}</th>
                  {series.map((s) => (
                    <td key={s.cle} className="fin">
                      {formater(s.valeurs[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** Jauge simple (taux de service, part non servie…) ; le pourcentage est écrit à côté. */
export function Jauge({ ratio, libelle }: { ratio: number; libelle: string }) {
  const part = Math.min(1, Math.max(0, ratio)) * 100
  return (
    <span className="jauge" role="img" aria-label={libelle}>
      <span className="jauge-remplie" style={{ inlineSize: `${part}%` }} />
    </span>
  )
}
