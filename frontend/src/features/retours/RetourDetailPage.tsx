import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { aujourdhuiIso, formatDateHeure, formatMontant, formatNombre } from '../../format'
import { CLES_DEMANDES } from '../demandes/api'
import { CLES_QUARANTAINE } from '../quarantaine/api'
import {
  CLES_RETOURS,
  DECISIONS,
  decisionParDefaut,
  decisionPossible,
  motifObligatoire,
  traiterRetour,
  useRetour,
  type DecisionRetour,
  type LigneRetourDto,
  type RetourDto,
} from './api'
import { EtatLot } from './RetourEditeur'
import '../demandes/demandes.css'
import '../sorties/sorties.css'
import './retours.css'

type Choix = { decision: DecisionRetour; motif: string }

const TON_DECISION: Record<DecisionRetour, 'succes' | 'alerte' | 'danger' | 'neutre'> = {
  ACCEPTE: 'succes',
  QUARANTAINE: 'alerte',
  DETRUIT: 'danger',
  REFUSE: 'neutre',
}

/**
 * Détail d'un retour. La pharmacie satellite y suit la décision de la centrale ; le pharmacien de la centrale
 * y décide, lot par lot, de ce que devient chaque produit rendu.
 */
export default function RetourDetailPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const { id } = useParams()
  const { aRole } = useAuth()
  const satellite = aRole('SATELLITE')
  const decideur = aRole('ADMIN', 'PHARMACIEN')
  const retour = useRetour(Number(id))

  if (retour.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (retour.isError) return <p className="message-erreur">{message(retour.error)}</p>
  const r = retour.data
  const aDecider = r.statut === 'ENVOYE'
  const total = r.lignes.reduce((s, l) => s + l.valeur, 0)

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to={satellite ? '/retours' : '/retours-pharmacies'}>{satellite ? t('retours.titre') : t('retours.titreCentral')}</Link>
          </p>
          <h1 className="demande-titre">
            <span className="code">{r.numero}</span>
            {aDecider ? (
              <Badge ton="alerte">{t(satellite ? 'retours.statuts.ENVOYE' : 'retours.statuts.aDecider')}</Badge>
            ) : (
              <Badge ton="succes">{t('retours.statuts.TRAITE')}</Badge>
            )}
          </h1>
        </div>
        <div className="page-actions">
          <Button onClick={() => window.print()}>{t('retours.detail.imprimer')}</Button>
        </div>
      </div>

      <section className="panneau">
        <dl className="fiche">
          <div>
            <dt>{t('retours.pharmacie')}</dt>
            <dd>{r.pharmacie}</dd>
          </div>
          <div>
            <dt>{t('retours.envoyeLe')}</dt>
            <dd>{formatDateHeure(r.date)}</dd>
          </div>
          <div>
            <dt>{t('retours.envoyePar')}</dt>
            <dd>{r.creePar}</dd>
          </div>
          <div>
            <dt>{t('retours.valeur')}</dt>
            <dd>{formatMontant(total)}</dd>
          </div>
          {r.traiteLe && (
            <div>
              <dt>{t('retours.traitePar')}</dt>
              <dd>
                {r.traitePar}, {formatDateHeure(r.traiteLe)}
              </dd>
            </div>
          )}
          {r.note && (
            <div className="fiche-large">
              <dt>{t('retours.note')}</dt>
              <dd>{r.note}</dd>
            </div>
          )}
        </dl>
        {aDecider && satellite && <p className="sous-texte">{t('retours.detail.attente')}</p>}
      </section>

      {aDecider && decideur ? <Decisions retour={r} /> : <TableLignes retour={r} />}
    </>
  )
}

function TableLignes({ retour }: { retour: RetourDto }) {
  const { t } = useTranslation()
  const aujourdhui = aujourdhuiIso()
  return (
    <section className="panneau" aria-labelledby="retour-lignes">
      <h2 id="retour-lignes" className="panneau-titre">
        {t('retours.detail.produits')}
      </h2>
      <div className="table-conteneur">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">{t('retours.produit')}</th>
              <th scope="col">{t('retours.lot')}</th>
              <th scope="col" className="fin">
                {t('retours.quantite')}
              </th>
              <th scope="col">{t('retours.etat')}</th>
              <th scope="col">{t('retours.motif')}</th>
              <th scope="col">{t('retours.decision')}</th>
            </tr>
          </thead>
          <tbody>
            {retour.lignes.map((l) => (
              <tr key={l.id}>
                <td>
                  <Produit l={l} />
                </td>
                <td>
                  <EtatLot lot={{ numeroLot: l.lotNumero, datePeremption: l.datePeremption, bloque: l.bloque }} aujourdhui={aujourdhui} />
                </td>
                <td className="fin code">{formatNombre(l.quantite)}</td>
                <td>{t(`sorties.retour.etats.${l.etat}`)}</td>
                <td>{l.motif}</td>
                <td>
                  {l.decision ? (
                    <div className="cellule-produit">
                      <span>
                        <Badge ton={TON_DECISION[l.decision]}>{t(`retours.decisions.${l.decision}`)}</Badge>
                      </span>
                      {l.decisionMotif && <span>{l.decisionMotif}</span>}
                    </div>
                  ) : (
                    <span className="muet">{t('retours.detail.enAttente')}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Produit({ l }: { l: LigneRetourDto }) {
  return (
    <div className="cellule-produit">
      <strong>{l.produitNom}</strong>
      <span>
        <span className="code">{l.produitCode}</span>
        {l.formeDosage ? `, ${l.formeDosage}` : ''}
      </span>
    </div>
  )
}

/** Une décision par lot : accepter, isoler, détruire ou refuser ; les choix impossibles sont grisés et expliqués. */
function Decisions({ retour }: { retour: RetourDto }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const aujourdhui = aujourdhuiIso()
  const [choix, setChoix] = useState<Record<number, Choix>>(() =>
    Object.fromEntries(retour.lignes.map((l) => [l.id, { decision: decisionParDefaut(l), motif: '' }])),
  )
  const [tente, setTente] = useState(false)
  const [confirmer, setConfirmer] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const manquants = retour.lignes.filter((l) => motifObligatoire(choix[l.id].decision) && !choix[l.id].motif.trim())
  const compte = (d: DecisionRetour) => retour.lignes.filter((l) => choix[l.id].decision === d).length
  const changer = (id: number, c: Partial<Choix>) => setChoix((x) => ({ ...x, [id]: { ...x[id], ...c } }))

  const demander = () => {
    setTente(true)
    if (manquants.length === 0) setConfirmer(true)
  }

  const enregistrer = async () => {
    setEnvoi(true)
    setErreur(null)
    try {
      await traiterRetour(retour.id, {
        lignes: retour.lignes.map((l) => ({
          ligneId: l.id,
          decision: choix[l.id].decision,
          motif: choix[l.id].motif.trim() || null,
        })),
      })
      await Promise.all([
        client.invalidateQueries({ queryKey: CLES_RETOURS.tout }),
        client.invalidateQueries({ queryKey: CLES_QUARANTAINE.tout }),
        client.invalidateQueries({ queryKey: CLES_DEMANDES.compteurs }),
        client.invalidateQueries({ queryKey: ['stock'] }),
      ])
      toast.succes(t('retours.decider.enregistre', { numero: retour.numero }))
      setConfirmer(false)
    } catch (e) {
      setErreur(message(e))
      setConfirmer(false)
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <section className="panneau" aria-labelledby="retour-decisions">
      <h2 id="retour-decisions" className="panneau-titre">
        {t('retours.decider.titre')}
      </h2>
      <p className="sous-texte">{t('retours.decider.intro')}</p>
      <ul className="decisions-retour">
        {retour.lignes.map((l) => {
          const c = choix[l.id]
          const refuseAccepte = !decisionPossible(l, 'ACCEPTE')
          const motifManquant = tente && motifObligatoire(c.decision) && !c.motif.trim()
          return (
            <li key={l.id} className="decision-retour">
              <div className="decision-retour-produit">
                <Produit l={l} />
                <EtatLot lot={{ numeroLot: l.lotNumero, datePeremption: l.datePeremption, bloque: l.bloque }} aujourdhui={aujourdhui} />
                <dl className="decision-retour-faits">
                  <div>
                    <dt>{t('retours.quantite')}</dt>
                    <dd className="code">
                      {formatNombre(l.quantite)} · {formatMontant(l.valeur)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('retours.etat')}</dt>
                    <dd>
                      {l.etat === 'INTACT' ? (
                        t(`sorties.retour.etats.${l.etat}`)
                      ) : (
                        <Badge ton="alerte">{t(`sorties.retour.etats.${l.etat}`)}</Badge>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('retours.motif')}</dt>
                    <dd>{l.motif}</dd>
                  </div>
                </dl>
              </div>
              <div className="decision-retour-choix">
                <div className="segments" role="radiogroup" aria-label={t('retours.decider.choix', { nom: l.produitNom, lot: l.lotNumero })}>
                  {DECISIONS.map((d) => {
                    const possible = decisionPossible(l, d)
                    return (
                      <label key={d} className={['segment', c.decision === d ? 'actif' : '', possible ? '' : 'desactive'].join(' ')}>
                        <input
                          type="radio"
                          name={`decision-${l.id}`}
                          value={d}
                          checked={c.decision === d}
                          disabled={!possible}
                          onChange={() => changer(l.id, { decision: d })}
                        />
                        {t(`retours.decisions.${d}`)}
                      </label>
                    )
                  })}
                </div>
                {refuseAccepte && <p className="sous-texte">{t(raisonRefus(l))}</p>}
                <p className="sous-texte">{t(`retours.decider.effet.${c.decision}`)}</p>
                <label className="decision-retour-motif">
                  <span>
                    {t('retours.decider.motif')}
                    {motifObligatoire(c.decision) ? ' *' : ` (${t('retours.decider.facultatif')})`}
                  </span>
                  <input
                    value={c.motif}
                    maxLength={300}
                    onChange={(e) => changer(l.id, { motif: e.target.value })}
                    aria-invalid={motifManquant || undefined}
                  />
                </label>
                {motifManquant && (
                  <span className="sous-texte erreur">{t(c.decision === 'REFUSE' ? 'retours.decider.motifRefus' : 'retours.decider.motifDestruction')}</span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {erreur && (
        <p className="message-erreur" role="alert">
          {erreur}
        </p>
      )}
      <div className="page-actions">
        <Button variant="primary" onClick={demander}>
          {t('retours.decider.enregistrer')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmer}
        titre={t('retours.decider.confirmerTitre', { numero: retour.numero })}
        message={
          <ul className="liste-simple">
            {DECISIONS.filter((d) => compte(d) > 0).map((d) => (
              <li key={d}>{t(`retours.decider.resume.${d}`, { count: compte(d) })}</li>
            ))}
          </ul>
        }
        libelleConfirmer={t('retours.decider.confirmer')}
        enCours={envoi}
        onConfirmer={enregistrer}
        onAnnuler={() => setConfirmer(false)}
      />
    </section>
  )
}

function raisonRefus(l: LigneRetourDto): string {
  if (l.perime) return 'retours.decider.pasAccepte.perime'
  if (l.bloque) return 'retours.decider.pasAccepte.bloque'
  return 'retours.decider.pasAccepte.etat'
}
