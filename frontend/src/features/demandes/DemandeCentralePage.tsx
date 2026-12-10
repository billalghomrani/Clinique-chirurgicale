import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Field from '../../components/Field'
import Icone from '../../components/Icone'
import Modal from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate } from '../../format'
import { quantiteLisible } from '../achats/quantites'
import { EtiquetteLot } from '../stock/affichage'
import '../stock/stock.css'
import { CLES_DEMANDES, ouvrirBonTransfert, refuserDemande, useDemande, type DemandeDto, type LigneEnvoiDto } from './api'
import FormulaireValidation from './FormulaireValidation'
import LignesDemande from './LignesDemande'
import ResumeDemande from './ResumeDemande'
import StatutDemande from './StatutDemande'
import './demandes.css'

/** Une demande vue de la pharmacie centrale : validation, préparation, suivi de l'envoi. */
export default function DemandeCentralePage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const demande = useDemande(id)

  if (demande.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (demande.isError) {
    const introuvable = demande.error instanceof ApiError && demande.error.status === 404
    return (
      <div className="formulaire">
        <p className="message-erreur">{introuvable ? t('erreurs.DEMANDE_INTROUVABLE') : message(demande.error)}</p>
        <Link to="/demandes-pharmacies">{t('demandesPharmacies.retourListe')}</Link>
      </div>
    )
  }
  return <DemandeCentrale key={`${demande.data.id}-${demande.data.statut}`} demande={demande.data} />
}

function DemandeCentrale({ demande: d }: { demande: DemandeDto }) {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const toast = useToast()
  const message = useErrorMessage()
  const [refus, setRefus] = useState(false)
  const pharmacien = aRole('PHARMACIEN')
  const refusable = pharmacien && (d.statut === 'ENVOYEE' || d.statut === 'VALIDEE')

  async function bonTransfert() {
    try {
      await ouvrirBonTransfert(d)
    } catch (err) {
      toast.erreur(message(err))
    }
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/demandes-pharmacies">{t('demandesPharmacies.titre')}</Link>
          </p>
          <h1 className="demande-titre">
            <span className="code">{d.numero}</span> <StatutDemande statut={d.statut} />
            {d.urgent && <Badge ton="danger">{t('demandes.urgent')}</Badge>}
          </h1>
        </div>
        <div className="page-actions">
          {refusable && (
            <Button variant="ghost" onClick={() => setRefus(true)}>
              {t('demandesPharmacies.refuser')}
            </Button>
          )}
          {d.expedieeLe && (
            <Button onClick={bonTransfert}>
              <Icone nom="imprimer" />
              {t('demandes.bonTransfert')}
            </Button>
          )}
          {d.statut === 'VALIDEE' && aRole('PHARMACIEN', 'PREPARATEUR') && (
            <Link className="btn btn-primary" to={`/demandes-pharmacies/${d.id}/preparation`}>
              <Icone nom="scan" />
              {t('demandesPharmacies.preparer')}
            </Link>
          )}
        </div>
      </div>

      {d.statut === 'REFUSEE' && (
        <p className="demande-refus">
          <strong>{t('demandesPharmacies.refuseeTitre')}</strong> {d.motifRefus}
        </p>
      )}

      <ResumeDemande demande={d} />
      {d.statut === 'ENVOYEE' && pharmacien ? <FormulaireValidation demande={d} /> : <LignesDemande demande={d} />}
      {d.expedieeLe && d.envois.length > 0 && <TableEnvois envois={d.envois} />}

      {refus && <RefusModal demande={d} onClose={() => setRefus(false)} />}
    </>
  )
}

/** Lots envoyés, avec ce que la pharmacie a reçu et l'écart éventuel. */
function TableEnvois({ envois }: { envois: LigneEnvoiDto[] }) {
  const { t } = useTranslation()
  const vide = <span className="muet">—</span>
  return (
    <section className="panneau" aria-labelledby="demande-envois">
      <h2 id="demande-envois" className="panneau-titre">
        {t('demandesPharmacies.envois.titre')}
      </h2>
      <div className="table-conteneur">
        <table className="table table-demande">
          <caption className="visually-hidden">{t('demandesPharmacies.envois.titre')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('demandes.produit')}</th>
              <th scope="col">{t('mouvements.lot')}</th>
              <th scope="col">{t('maPharmacie.peremption')}</th>
              <th scope="col" className="fin">
                {t('demandes.envoye')}
              </th>
              <th scope="col" className="fin">
                {t('demandes.recu')}
              </th>
              <th scope="col">{t('demandesPharmacies.envois.ecart')}</th>
            </tr>
          </thead>
          <tbody>
            {envois.map((e) => {
              const lisible = (n: number) => quantiteLisible(t, n, e.unitesParBoite, e.uniteBase)
              const ecart = e.quantiteRecue === null ? 0 : e.quantiteEnvoyee - e.quantiteRecue
              return (
                <tr key={e.id}>
                  <td>{e.produitNom}</td>
                  <td>
                    <EtiquetteLot numero={e.numeroLot} datePeremption={e.datePeremption} />
                  </td>
                  <td>{formatDate(e.datePeremption)}</td>
                  <td className="fin">{lisible(e.quantiteEnvoyee)}</td>
                  <td className="fin">{e.quantiteRecue === null ? vide : lisible(e.quantiteRecue)}</td>
                  <td>
                    {ecart > 0 ? (
                      <span className="envoi-ecart">
                        <strong>{lisible(ecart)}</strong>
                        <span className="sous-texte">
                          {e.motif === 'AUTRE' && e.motifTexte ? e.motifTexte : e.motif && t(`demandes.motifsReception.${e.motif}`)}
                        </span>
                        <span className="sous-texte">
                          {e.traitement ? t(`demandes.traitements.${e.traitement}`) : t('demandesPharmacies.envois.aTraiter')}
                        </span>
                      </span>
                    ) : (
                      vide
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function RefusModal({ demande: d, onClose }: { demande: DemandeDto; onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const formulaire = useId()
  const [motif, setMotif] = useState('')
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)

  async function refuser(e: FormEvent) {
    e.preventDefault()
    if (motif.trim() === '') return
    setEnvoi(true)
    setErreur(null)
    try {
      client.setQueryData(CLES_DEMANDES.detail(d.id), await refuserDemande(d.id, motif.trim()))
      await client.invalidateQueries({ queryKey: CLES_DEMANDES.tout })
      toast.succes(t('demandesPharmacies.refusee', { numero: d.numero }))
      onClose()
    } catch (err) {
      setErreur(err)
      setEnvoi(false)
      if (err instanceof ApiError && err.code === 'DEMANDE_STATUT_INVALIDE') {
        await client.invalidateQueries({ queryKey: CLES_DEMANDES.detail(d.id) })
      }
    }
  }

  return (
    <Modal
      open
      titre={t('demandesPharmacies.refusTitre', { numero: d.numero })}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button type="submit" form={formulaire} variant="danger" disabled={envoi || motif.trim() === ''}>
            {t('demandesPharmacies.refuserLaDemande')}
          </Button>
        </>
      }
    >
      <form id={formulaire} className="formulaire" onSubmit={refuser}>
        <p>{t('demandesPharmacies.refusIntro', { pharmacie: d.emplacementNom })}</p>
        <Field label={t('demandesPharmacies.motifRefus')} requis>
          <textarea value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={500} rows={3} autoFocus />
        </Field>
        {erreur !== null && (
          <p className="message-erreur" role="alert">
            {message(erreur)}
          </p>
        )}
      </form>
    </Modal>
  )
}
