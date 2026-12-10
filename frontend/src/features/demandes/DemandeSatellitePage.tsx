import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import Icone from '../../components/Icone'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { annulerDemande, CLES_DEMANDES, ouvrirBonTransfert, useDemande, type DemandeDto } from './api'
import DemandeEditeur from './DemandeEditeur'
import LignesDemande from './LignesDemande'
import ResumeDemande from './ResumeDemande'
import StatutDemande from './StatutDemande'
import './demandes.css'

/** Une demande de la pharmacie satellite : le brouillon s'ouvre en saisie, sinon le suivi en lecture. */
export default function DemandeSatellitePage() {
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
        <Link to="/demandes">{t('demandes.retourListe')}</Link>
      </div>
    )
  }
  if (demande.data.statut === 'BROUILLON') return <DemandeEditeur key={demande.data.id} demande={demande.data} />
  return <SuiviDemande demande={demande.data} />
}

function SuiviDemande({ demande: d }: { demande: DemandeDto }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [annulation, setAnnulation] = useState(false)
  const [enCours, setEnCours] = useState(false)

  async function annuler() {
    setEnCours(true)
    try {
      client.setQueryData(CLES_DEMANDES.detail(d.id), await annulerDemande(d.id))
      await client.invalidateQueries({ queryKey: CLES_DEMANDES.tout })
      toast.succes(t('demandes.annulee', { numero: d.numero }))
      setAnnulation(false)
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setEnCours(false)
    }
  }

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
            <Link to="/demandes">{t('demandes.titre')}</Link>
          </p>
          <h1 className="demande-titre">
            <span className="code">{d.numero}</span> <StatutDemande statut={d.statut} />
            {d.urgent && <Badge ton="danger">{t('demandes.urgent')}</Badge>}
          </h1>
        </div>
        <div className="page-actions">
          {d.statut === 'ENVOYEE' && (
            <Button variant="ghost" onClick={() => setAnnulation(true)}>
              {t('demandes.annuler')}
            </Button>
          )}
          {d.expedieeLe && (
            <Button onClick={bonTransfert}>
              <Icone nom="imprimer" />
              {t('demandes.bonTransfert')}
            </Button>
          )}
          {d.statut === 'EXPEDIEE' && (
            <Link className="btn btn-primary" to={`/a-receptionner/${d.id}`}>
              <Icone nom="transfert" />
              {t('demandes.receptionner')}
            </Link>
          )}
        </div>
      </div>

      {d.statut === 'REFUSEE' && (
        <p className="demande-refus">
          <strong>{t('demandes.refuseeTitre')}</strong> {d.motifRefus}
        </p>
      )}

      <ResumeDemande demande={d} />
      <LignesDemande demande={d} />

      <ConfirmDialog
        open={annulation}
        titre={t('demandes.annulerTitre')}
        message={t('demandes.annulerMessage', { numero: d.numero })}
        libelleConfirmer={t('demandes.annuler')}
        danger
        enCours={enCours}
        onConfirmer={annuler}
        onAnnuler={() => setAnnulation(false)}
      />
    </>
  )
}
