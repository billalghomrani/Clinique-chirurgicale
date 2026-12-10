import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import Modal from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDateHeure } from '../../format'
import { quantiteLisible } from '../achats/quantites'
import { EtiquetteLot } from '../stock/affichage'
import '../stock/stock.css'
import { CLES_DEMANDES, traiterEcart, useEcarts, useEnvoisEnTransit, type EcartDto, type TraitementEcart } from './api'
import './demandes.css'

/** Écarts entre l'envoyé et le reçu à régler, et envois que les pharmacies n'ont pas encore réceptionnés. */
export default function EcartsPage() {
  const { t } = useTranslation()
  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('ecarts.titre')}</h1>
          <p>{t('ecarts.intro')}</p>
        </div>
      </div>
      <EcartsATraiter />
      <EnvoisNonReceptionnes />
    </>
  )
}

type Action = { ecart: EcartDto; traitement: TraitementEcart }

function EcartsATraiter() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const ecarts = useEcarts()
  const [action, setAction] = useState<Action | null>(null)
  const [enCours, setEnCours] = useState(false)
  const pharmacien = aRole('PHARMACIEN')

  async function traiter(motif: string | null) {
    if (!action) return
    const { ecart: e, traitement } = action
    setEnCours(true)
    try {
      const r = await traiterEcart(e.ligneEnvoiId, { traitement, motif })
      toast.succes(
        `${t(traitement === 'PERTE' ? 'ecarts.perteDeclaree' : 'ecarts.retourne')}${r.statut === 'CLOTUREE' ? ` ${t('ecarts.cloturee', { numero: e.demandeNumero })}` : ''}`,
      )
      setAction(null)
      await Promise.all([client.invalidateQueries({ queryKey: CLES_DEMANDES.tout }), client.invalidateQueries({ queryKey: ['stock'] })])
    } catch (err) {
      toast.erreur(message(err))
      setAction(null)
      if (err instanceof ApiError && (err.code === 'ECART_DEJA_TRAITE' || err.code === 'ECART_INEXISTANT')) {
        await client.invalidateQueries({ queryKey: CLES_DEMANDES.tout })
      }
    } finally {
      setEnCours(false)
    }
  }

  return (
    <section className="panneau" aria-labelledby="ecarts-a-traiter">
      <h2 id="ecarts-a-traiter" className="panneau-titre">
        {t('ecarts.aTraiter')}
      </h2>
      {ecarts.isPending && <p role="status">{t('commun.chargement')}</p>}
      {ecarts.isError && <p className="message-erreur">{message(ecarts.error)}</p>}
      {ecarts.data && ecarts.data.length === 0 && <EmptyState titre={t('ecarts.aucunEcart')} texte={t('ecarts.aucunEcartTexte')} />}
      {ecarts.data && ecarts.data.length > 0 && (
        <div className="table-conteneur">
          <table className="table table-ecarts">
            <caption className="visually-hidden">{t('ecarts.aTraiter')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('ecarts.demande')}</th>
                <th scope="col">{t('demandes.produit')}</th>
                <th scope="col">{t('mouvements.lot')}</th>
                <th scope="col" className="fin">
                  {t('demandes.envoye')}
                </th>
                <th scope="col" className="fin">
                  {t('demandes.recu')}
                </th>
                <th scope="col" className="fin">
                  {t('receptionEnvoi.ecart')}
                </th>
                <th scope="col">{t('receptionEnvoi.motif')}</th>
                <th scope="col">{t('ecarts.recueLe')}</th>
                {pharmacien && (
                  <th scope="col">
                    <span className="visually-hidden">{t('ecarts.actions')}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {ecarts.data.map((e) => {
                const lisible = (n: number) => quantiteLisible(t, n, e.unitesParBoite, e.uniteBase)
                const quoi = `${e.produitNom}, ${t('receptionEnvoi.lotN', { lot: e.numeroLot })}`
                return (
                  <tr key={e.ligneEnvoiId}>
                    <td>
                      <Link to={`/demandes-pharmacies/${e.demandeId}`} className="code">
                        {e.demandeNumero}
                      </Link>
                      <span className="sous-texte">{e.emplacementNom}</span>
                    </td>
                    <td>{e.produitNom}</td>
                    <td>
                      <EtiquetteLot numero={e.numeroLot} datePeremption={e.datePeremption} />
                    </td>
                    <td className="fin">{lisible(e.quantiteEnvoyee)}</td>
                    <td className="fin">{lisible(e.quantiteRecue)}</td>
                    <td className="fin">
                      <strong>{lisible(e.ecart)}</strong>
                    </td>
                    <td>
                      {e.motif && t(`demandes.motifsReception.${e.motif}`)}
                      {e.motifTexte && <span className="sous-texte">{e.motifTexte}</span>}
                    </td>
                    <td>{formatDateHeure(e.recueLe)}</td>
                    {pharmacien && (
                      <td>
                        <div className="ecarts-actions">
                          <Button taille="petite" aria-label={`${t('ecarts.retour')}, ${quoi}`} onClick={() => setAction({ ecart: e, traitement: 'RETOUR_CENTRAL' })}>
                            {t('ecarts.retour')}
                          </Button>
                          <Button
                            taille="petite"
                            variant="ghost"
                            aria-label={`${t('ecarts.perte')}, ${quoi}`}
                            onClick={() => setAction({ ecart: e, traitement: 'PERTE' })}
                          >
                            {t('ecarts.perte')}
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={action?.traitement === 'RETOUR_CENTRAL'}
        titre={t('ecarts.retourTitre')}
        message={
          action
            ? t('ecarts.retourMessage', { quantite: quantiteLisible(t, action.ecart.ecart, action.ecart.unitesParBoite, action.ecart.uniteBase) })
            : ''
        }
        libelleConfirmer={t('ecarts.remettre')}
        enCours={enCours}
        onConfirmer={() => traiter(null)}
        onAnnuler={() => setAction(null)}
      />
      {action?.traitement === 'PERTE' && (
        <PerteModal ecart={action.ecart} enCours={enCours} onDeclarer={traiter} onAnnuler={() => setAction(null)} />
      )}
    </section>
  )
}

function PerteModal({
  ecart: e,
  enCours,
  onDeclarer,
  onAnnuler,
}: {
  ecart: EcartDto
  enCours: boolean
  onDeclarer: (motif: string) => void
  onAnnuler: () => void
}) {
  const { t } = useTranslation()
  const formulaire = useId()
  const [motif, setMotif] = useState('')
  const quantite = quantiteLisible(t, e.ecart, e.unitesParBoite, e.uniteBase)

  function declarer(ev: FormEvent) {
    ev.preventDefault()
    if (motif.trim() !== '') onDeclarer(motif.trim())
  }

  return (
    <Modal
      open
      titre={t('ecarts.perteTitre')}
      onClose={onAnnuler}
      pied={
        <>
          <Button onClick={onAnnuler}>{t('commun.annuler')}</Button>
          <Button variant="danger" type="submit" form={formulaire} disabled={motif.trim() === '' || enCours}>
            {t('ecarts.declarer')}
          </Button>
        </>
      }
    >
      <form id={formulaire} onSubmit={declarer} className="formulaire">
        <p>{t('ecarts.perteMessage', { quantite, produit: e.produitNom, lot: e.numeroLot })}</p>
        <Field label={t('ecarts.motifPerte')} requis>
          <textarea rows={3} maxLength={300} value={motif} onChange={(ev) => setMotif(ev.target.value)} autoFocus />
        </Field>
      </form>
    </Modal>
  )
}

function EnvoisNonReceptionnes() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const envois = useEnvoisEnTransit()
  return (
    <section className="panneau" aria-labelledby="envois-en-transit">
      <h2 id="envois-en-transit" className="panneau-titre">
        {t('ecarts.enTransit')}
      </h2>
      {envois.isPending && <p role="status">{t('commun.chargement')}</p>}
      {envois.isError && <p className="message-erreur">{message(envois.error)}</p>}
      {envois.data && envois.data.length === 0 && <EmptyState titre={t('ecarts.aucunEnvoi')} texte={t('ecarts.aucunEnvoiTexte')} />}
      {envois.data && envois.data.length > 0 && (
        <div className="table-conteneur">
          <table className="table">
            <caption className="visually-hidden">{t('ecarts.enTransit')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('ecarts.demande')}</th>
                <th scope="col">{t('demandes.pharmacie')}</th>
                <th scope="col">{t('aReceptionner.expedieeLe')}</th>
                <th scope="col" className="fin">
                  {t('ecarts.depuis')}
                </th>
              </tr>
            </thead>
            <tbody>
              {envois.data.map((e) => (
                <tr key={e.demandeId}>
                  <td>
                    <Link to={`/demandes-pharmacies/${e.demandeId}`} className="code">
                      {e.numero}
                    </Link>
                  </td>
                  <td>{e.emplacementNom}</td>
                  <td>{formatDateHeure(e.expedieeLe)}</td>
                  <td className="fin">
                    {e.joursDepuisEnvoi === 0 ? t('ecarts.aujourdhui') : t('ecarts.jours', { count: e.joursDepuisEnvoi })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
