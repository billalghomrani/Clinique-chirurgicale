import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Icone from '../../components/Icone'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatDateHeure, formatMontant } from '../../format'
import { CLE_TARIFS, supprimerTarif, useFournisseur, useTarifs, type FournisseurDto, type TarifDto } from './api'
import FournisseurForm from './FournisseurForm'
import TarifModal from './TarifModal'
import './fournisseurs.css'

export default function FournisseurDetailPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const fournisseur = useFournisseur(id)

  if (fournisseur.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (fournisseur.isError) {
    const introuvable = fournisseur.error instanceof ApiError && fournisseur.error.status === 404
    return (
      <div className="formulaire">
        <p className="message-erreur">{introuvable ? t('fournisseurs.introuvable') : message(fournisseur.error)}</p>
        <Link to="/fournisseurs">{t('fournisseurs.retourListe')}</Link>
      </div>
    )
  }
  return <Fiche fournisseur={fournisseur.data} />
}

function Fiche({ fournisseur: f }: { fournisseur: FournisseurDto }) {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const [modification, setModification] = useState(false)
  const peutModifier = aRole('PHARMACIEN')
  const vide = <span className="muet">{t('fournisseurs.nonRenseigne')}</span>

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/fournisseurs">{t('fournisseurs.titre')}</Link>
          </p>
          <h1>
            {f.nom} {!f.actif && <Badge>{t('commun.inactif')}</Badge>}
          </h1>
        </div>
        {peutModifier && (
          <div className="page-actions">
            <Button variant="primary" onClick={() => setModification(true)}>
              {t('commun.modifier')}
            </Button>
          </div>
        )}
      </div>

      <section className="panneau" aria-labelledby="titre-fiche">
        <h2 id="titre-fiche" className="panneau-titre">
          {t('fournisseurs.fiche')}
        </h2>
        <dl className="fiche">
          <div>
            <dt>{t('fournisseurs.telephone')}</dt>
            <dd>{f.telephone ?? vide}</dd>
          </div>
          <div>
            <dt>{t('fournisseurs.adresse')}</dt>
            <dd>{f.adresse ?? vide}</dd>
          </div>
          <div>
            <dt>{t('fournisseurs.registreCommerce')}</dt>
            <dd>{f.registreCommerce ?? vide}</dd>
          </div>
          <div>
            <dt>{t('fournisseurs.delaiCourt')}</dt>
            <dd>{f.delaiHabituelJours === null ? vide : t('fournisseurs.jours', { count: f.delaiHabituelJours })}</dd>
          </div>
        </dl>
        {f.notes && (
          <dl className="fiche fiche-notes">
            <div>
              <dt>{t('fournisseurs.notes')}</dt>
              <dd>{f.notes}</dd>
            </div>
          </dl>
        )}
      </section>

      <Tarifs fournisseurId={f.id} peutModifier={peutModifier} />

      {modification && <FournisseurForm fournisseur={f} onClose={() => setModification(false)} />}
    </>
  )
}

function Tarifs({ fournisseurId, peutModifier }: { fournisseurId: number; peutModifier: boolean }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const tarifs = useTarifs(fournisseurId)
  const [fenetre, setFenetre] = useState<{ tarif?: TarifDto } | null>(null)
  const [aRetirer, setARetirer] = useState<TarifDto | null>(null)
  const [enCours, setEnCours] = useState(false)

  async function retirer(tarif: TarifDto) {
    setEnCours(true)
    try {
      await supprimerTarif(fournisseurId, tarif.produitId)
      await client.invalidateQueries({ queryKey: CLE_TARIFS(fournisseurId) })
      toast.succes(t('fournisseurs.tarifs.supprime'))
      setARetirer(null)
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setEnCours(false)
    }
  }

  return (
    <section className="panneau" aria-labelledby="titre-tarifs">
      <div className="section-entete">
        <div>
          <h2 id="titre-tarifs">{t('fournisseurs.tarifs.titre')}</h2>
          <p className="section-intro">{t('fournisseurs.tarifs.intro')}</p>
        </div>
        {peutModifier && (
          <Button onClick={() => setFenetre({})}>
            <Icone nom="plus" />
            {t('fournisseurs.tarifs.ajouter')}
          </Button>
        )}
      </div>
      {tarifs.isError && <p className="message-erreur">{message(tarifs.error)}</p>}
      {tarifs.data && (
        <DataTable<TarifDto>
          legende={t('fournisseurs.tarifs.titre')}
          lignes={tarifs.data}
          cleLigne={(l) => l.produitId}
          vide={<EmptyState titre={t('fournisseurs.tarifs.vide')} texte={t('fournisseurs.tarifs.videTexte')} />}
          colonnes={[
            {
              cle: 'produit',
              titre: t('fournisseurs.tarifs.produit'),
              rendu: (l) => (
                <div className="cellule-produit">
                  <strong>{l.produitNom}</strong>
                  <span className="code">{l.produitCode}</span>
                </div>
              ),
            },
            {
              cle: 'prix',
              titre: t('fournisseurs.tarifs.prixBoite'),
              alignement: 'end',
              rendu: (l) => <span className="nombre">{formatMontant(l.prixBoite)}</span>,
            },
            {
              cle: 'reel',
              titre: t('fournisseurs.tarifs.dernierPrix'),
              alignement: 'end',
              rendu: (l) =>
                l.dernierPrixReelBoite === null || l.dernierPrixReelDate === null ? (
                  <span className="muet">—</span>
                ) : (
                  <div className="prix-reel">
                    <span className="nombre">{formatMontant(l.dernierPrixReelBoite)}</span>
                    <span className="muet">{formatDate(l.dernierPrixReelDate)}</span>
                  </div>
                ),
            },
            {
              cle: 'modifie',
              titre: t('fournisseurs.tarifs.modifieLe'),
              rendu: (l) => <span className="muet">{formatDateHeure(l.modifieLe).slice(0, 10)}</span>,
            },
            ...(peutModifier
              ? [
                  {
                    cle: 'actions',
                    titre: <span className="visually-hidden">{t('commun.actions')}</span>,
                    alignement: 'end' as const,
                    rendu: (l: TarifDto) => (
                      <div className="actions-ligne">
                        <Button
                          taille="petite"
                          variant="ghost"
                          onClick={() => setFenetre({ tarif: l })}
                          aria-label={`${t('commun.modifier')} ${l.produitNom}`}
                        >
                          {t('commun.modifier')}
                        </Button>
                        <Button
                          taille="petite"
                          variant="ghost"
                          onClick={() => setARetirer(l)}
                          aria-label={`${t('fournisseurs.tarifs.supprimer')} ${l.produitNom}`}
                        >
                          {t('fournisseurs.tarifs.supprimer')}
                        </Button>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
      {fenetre && <TarifModal fournisseurId={fournisseurId} tarif={fenetre.tarif} onClose={() => setFenetre(null)} />}
      <ConfirmDialog
        open={aRetirer !== null}
        titre={t('fournisseurs.tarifs.supprimerTitre')}
        message={t('fournisseurs.tarifs.supprimerMessage', { produit: aRetirer?.produitNom ?? '' })}
        libelleConfirmer={t('fournisseurs.tarifs.supprimer')}
        danger
        enCours={enCours}
        onConfirmer={() => aRetirer && retirer(aRetirer)}
        onAnnuler={() => setARetirer(null)}
      />
    </section>
  )
}
