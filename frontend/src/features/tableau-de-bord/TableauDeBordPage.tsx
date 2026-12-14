import { useQueryClient } from '@tanstack/react-query'
import { useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../auth/AuthContext'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { aujourdhuiIso, formatDate } from '../../format'
import { useEmplacements } from '../parametres/api'
import {
  CLES_TABLEAU,
  enregistrerDisposition,
  reinitialiserDisposition,
  useDisposition,
  useTableau,
  type Bloc,
} from './api'
import {
  BlocAlertes,
  BlocConsommation,
  BlocDemandes,
  BlocEvolution,
  BlocIndicateurs,
  BlocNonServis,
  BlocPeremptions,
  BlocRuptures,
  BlocTopProduits,
  BlocValeurPharmacies,
  type ContexteBloc,
} from './blocs'
import './tableau.css'

const RENDUS: Record<Bloc, ComponentType<ContexteBloc>> = {
  INDICATEURS: BlocIndicateurs,
  ALERTES: BlocAlertes,
  VALEUR_PHARMACIES: BlocValeurPharmacies,
  EVOLUTION: BlocEvolution,
  CONSOMMATION_PHARMACIES: BlocConsommation,
  TOP_PRODUITS: BlocTopProduits,
  RUPTURES: BlocRuptures,
  PEREMPTIONS: BlocPeremptions,
  NON_SERVIS: BlocNonServis,
  DEMANDES: BlocDemandes,
}

/** Blocs qui prennent toute la largeur ; les autres vont par deux sur un grand écran. */
const LARGES: Bloc[] = ['INDICATEURS', 'ALERTES', 'EVOLUTION', 'RUPTURES']

type Periode = '7' | '30' | '90' | '365' | 'perso'
const PERIODES: Periode[] = ['7', '30', '90', '365', 'perso']

function decaler(iso: string, jours: number): string {
  const [a, m, j] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1, j + jours))
  return d.toISOString().slice(0, 10)
}

/**
 * Tableau de bord : chiffres clés, alertes, graphiques et listes à traiter, sur la période choisie. Chacun
 * choisit les blocs qu'il affiche et leur ordre (mode « Personnaliser »), enregistrés pour son compte.
 */
export default function TableauDeBordPage() {
  const { t } = useTranslation()
  const { me, aRole } = useAuth()
  const satellite = aRole('SATELLITE')
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const aujourdhui = aujourdhuiIso()
  const [periode, setPeriode] = useState<Periode>('30')
  const [perso, setPerso] = useState({ du: decaler(aujourdhui, -29), au: aujourdhui })
  const [emplacementId, setEmplacementId] = useState('')
  const [brouillon, setBrouillon] = useState<Bloc[] | null>(null)
  const [enregistrement, setEnregistrement] = useState(false)

  const du = periode === 'perso' ? perso.du : decaler(aujourdhui, -(Number(periode) - 1))
  const au = periode === 'perso' ? perso.au : aujourdhui
  const persoValide = Boolean(perso.du && perso.au && perso.du <= perso.au)
  const filtre = { du, au, emplacementId: !satellite && emplacementId ? Number(emplacementId) : undefined }
  const tableau = useTableau(periode === 'perso' && !persoValide ? { du: aujourdhui, au: aujourdhui } : filtre)
  const disposition = useDisposition()
  const emplacements = useEmplacements(!satellite)
  const pharmacies = satellite ? [] : (emplacements.data ?? []).filter((e) => e.actif && (e.type === 'CENTRAL' || e.type === 'SATELLITE'))

  const enEdition = brouillon !== null
  const blocs = brouillon ?? disposition.data?.blocs ?? []
  const masques = (disposition.data?.disponibles ?? []).filter((b) => !blocs.includes(b))

  function deplacer(index: number, pas: number) {
    if (!brouillon) return
    const cible = index + pas
    if (cible < 0 || cible >= brouillon.length) return
    const copie = [...brouillon]
    ;[copie[index], copie[cible]] = [copie[cible], copie[index]]
    setBrouillon(copie)
  }

  async function sauver(action: () => Promise<unknown>, succes: string) {
    setEnregistrement(true)
    try {
      client.setQueryData(CLES_TABLEAU.disposition, await action())
      setBrouillon(null)
      toast.succes(succes)
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setEnregistrement(false)
    }
  }

  const donnees = tableau.data
  const contexte: ContexteBloc | null = donnees
    ? { donnees, satellite, unePharmacie: satellite || donnees.emplacementId != null }
    : null

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('tableau.titre')}</h1>
          <p>
            {satellite ? t('tableau.introSatellite', { nom: me?.emplacementNom ?? '' }) : t('tableau.intro')}
            {donnees && ` ${t('tableau.periodeDu', { du: formatDate(donnees.du), au: formatDate(donnees.au) })}`}
          </p>
        </div>
        <div className="page-actions">
          {enEdition ? (
            <>
              <Button variant="ghost" onClick={() => setBrouillon(null)} disabled={enregistrement}>
                {t('commun.annuler')}
              </Button>
              <Button
                onClick={() => sauver(reinitialiserDisposition, t('tableau.perso.retabli'))}
                disabled={enregistrement || disposition.data?.parDefaut}
              >
                {t('tableau.perso.retablir')}
              </Button>
              <Button variant="primary" onClick={() => sauver(() => enregistrerDisposition(brouillon), t('tableau.perso.enregistre'))} disabled={enregistrement}>
                {t('tableau.perso.enregistrer')}
              </Button>
            </>
          ) : (
            <Button onClick={() => setBrouillon(disposition.data?.blocs ?? [])} disabled={!disposition.data}>
              {t('tableau.perso.personnaliser')}
            </Button>
          )}
        </div>
      </div>

      <div className="tableau-filtres">
        <div className="segments" role="group" aria-label={t('tableau.periode')}>
          {PERIODES.map((p) => (
            <button key={p} type="button" className={periode === p ? 'segment actif' : 'segment'} aria-pressed={periode === p} onClick={() => setPeriode(p)}>
              {t(`tableau.periodes.${p}`)}
            </button>
          ))}
        </div>
        {periode === 'perso' && (
          <div className="tableau-dates">
            <Field label={t('tableau.du')}>
              <input type="date" value={perso.du} max={perso.au || undefined} onChange={(e) => setPerso({ ...perso, du: e.target.value })} />
            </Field>
            <Field label={t('tableau.au')} error={!persoValide ? t('tableau.datesInvalides') : undefined}>
              <input type="date" value={perso.au} min={perso.du || undefined} onChange={(e) => setPerso({ ...perso, au: e.target.value })} />
            </Field>
          </div>
        )}
        {!satellite && (
          <Field label={t('tableau.pharmacie')} className="tableau-pharmacie">
            <select value={emplacementId} onChange={(e) => setEmplacementId(e.target.value)}>
              <option value="">{t('tableau.toutes')}</option>
              {pharmacies.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.type === 'CENTRAL' ? `${e.nom} (${t('tableau.centrale')})` : e.nom}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {enEdition && (
        <section className="panneau tableau-ajout" aria-labelledby="tableau-ajout-titre">
          <h2 id="tableau-ajout-titre" className="panneau-titre">
            {t('tableau.perso.titre')}
          </h2>
          <p className="sous-texte">{t('tableau.perso.aide')}</p>
          {masques.length === 0 ? (
            <p className="muet">{t('tableau.perso.tousAffiches')}</p>
          ) : (
            <ul className="tableau-masques">
              {masques.map((b) => (
                <li key={b}>
                  <Button taille="petite" onClick={() => setBrouillon([...(brouillon ?? []), b])}>
                    {t('tableau.perso.ajouter', { bloc: t(`tableau.blocs.${b}`) })}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tableau.isError && (
        <p className="message-erreur" role="alert">
          {message(tableau.error)}
        </p>
      )}

      {blocs.length === 0 && disposition.data && !enEdition ? (
        <div className="panneau">
          <EmptyState
            titre={t('tableau.perso.aucunBloc')}
            texte={t('tableau.perso.aucunBlocTexte')}
            action={<Button onClick={() => setBrouillon([])}>{t('tableau.perso.personnaliser')}</Button>}
          />
        </div>
      ) : (
        <div className="tableau-grille" aria-busy={tableau.isFetching || undefined}>
          {blocs.map((b, index) => {
            const Rendu = RENDUS[b]
            const id = `bloc-${b}`
            return (
              <section key={b} className={LARGES.includes(b) ? 'panneau tableau-bloc large' : 'panneau tableau-bloc'} aria-labelledby={id}>
                <div className="tableau-bloc-entete">
                  <h2 id={id}>{t(`tableau.blocs.${b}`)}</h2>
                  {enEdition && (
                    <div className="tableau-bloc-actions">
                      <Button taille="petite" variant="ghost" onClick={() => deplacer(index, -1)} disabled={index === 0} aria-label={t('tableau.perso.monter', { bloc: t(`tableau.blocs.${b}`) })}>
                        ↑
                      </Button>
                      <Button
                        taille="petite"
                        variant="ghost"
                        onClick={() => deplacer(index, 1)}
                        disabled={index === blocs.length - 1}
                        aria-label={t('tableau.perso.descendre', { bloc: t(`tableau.blocs.${b}`) })}
                      >
                        ↓
                      </Button>
                      <Button
                        taille="petite"
                        variant="ghost"
                        onClick={() => setBrouillon(blocs.filter((x) => x !== b))}
                        aria-label={t('tableau.perso.retirerBloc', { bloc: t(`tableau.blocs.${b}`) })}
                      >
                        {t('tableau.perso.retirer')}
                      </Button>
                    </div>
                  )}
                </div>
                {contexte ? <Rendu {...contexte} /> : <p className="muet">{t('commun.chargement')}</p>}
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}
