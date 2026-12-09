import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import DataTable from '../../components/DataTable'
import Icone from '../../components/Icone'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate } from '../../format'
import { annulerBon, CLES_BONS, cloturerBon, ouvrirPdfBon, type BonDto, type LigneBonDto } from './api'
import { quantiteLisible } from './quantites'
import StatutBonBadge from './StatutBon'
import './achats.css'

type Action = 'annuler' | 'cloturer'

/** Bon validé (ou brouillon vu sans droit d'écriture) : ce qui a été commandé, reçu, et ce qui reste attendu. */
export default function BonDetail({ bon }: { bon: BonDto }) {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [confirmation, setConfirmation] = useState<Action | null>(null)
  const [enCours, setEnCours] = useState(false)
  const peutAgir = aRole('PHARMACIEN')
  const annulable = bon.statut === 'ENVOYE' && bon.receptions.length === 0
  // Envoyé avec des livraisons : elles n'ont apporté que des produits hors bon, le reste peut ne jamais venir.
  const cloturable = bon.statut === 'RECU_PARTIEL' || (bon.statut === 'ENVOYE' && bon.receptions.length > 0)
  const vide = <span className="muet">—</span>
  const qte = (l: LigneBonDto, unites: number) => quantiteLisible(t, unites, l.unitesParBoite, l.uniteBase)

  async function confirmer() {
    if (!confirmation) return
    setEnCours(true)
    try {
      const modifie = confirmation === 'annuler' ? await annulerBon(bon.id) : await cloturerBon(bon.id)
      client.setQueryData(CLES_BONS.detail(bon.id), modifie)
      await client.invalidateQueries({ queryKey: ['bons', 'liste'] })
      toast.succes(t(confirmation === 'annuler' ? 'achats.detail.annule' : 'achats.detail.cloture'))
      setConfirmation(null)
    } catch (err) {
      toast.erreur(message(err))
    } finally {
      setEnCours(false)
    }
  }

  async function imprimer() {
    try {
      await ouvrirPdfBon(bon.id, bon.numero)
    } catch (err) {
      toast.erreur(message(err))
    }
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/achats">{t('achats.titre')}</Link>
          </p>
          <h1>
            <span className="code">{bon.numero}</span> <StatutBonBadge statut={bon.statut} />
          </h1>
        </div>
        {peutAgir && (
          <div className="page-actions">
            {cloturable && (
              <Button onClick={() => setConfirmation('cloturer')}>{t('achats.detail.cloturer')}</Button>
            )}
            {annulable && (
              <Button variant="ghost" onClick={() => setConfirmation('annuler')}>
                {t('achats.detail.annuler')}
              </Button>
            )}
            {bon.statut !== 'ANNULE' && bon.fournisseurId !== null && (
              <Button variant="primary" onClick={imprimer}>
                <Icone nom="imprimer" />
                {bon.statut === 'BROUILLON' ? t('achats.detail.apercu') : t('achats.detail.reimprimer')}
              </Button>
            )}
          </div>
        )}
      </div>

      <section className="panneau" aria-labelledby="bon-fiche">
        <h2 id="bon-fiche" className="visually-hidden">
          {t('achats.numero')} {bon.numero}
        </h2>
        <dl className="fiche">
          <div>
            <dt>{t('achats.fournisseur')}</dt>
            <dd>{bon.fournisseurNom ?? <span className="muet">{t('achats.sansFournisseur')}</span>}</dd>
          </div>
          <div>
            <dt>{t('achats.date')}</dt>
            <dd>{formatDate(bon.dateBon)}</dd>
          </div>
          <div>
            <dt>{t('achats.envoyeLe')}</dt>
            <dd>{bon.dateEnvoi ? formatDate(bon.dateEnvoi) : vide}</dd>
          </div>
          <div>
            <dt>{t('achats.creePar')}</dt>
            <dd>{bon.creePar}</dd>
          </div>
        </dl>
        {bon.note && (
          <dl className="fiche bon-note-lecture">
            <div>
              <dt>{t('achats.note')}</dt>
              <dd>{bon.note}</dd>
            </div>
          </dl>
        )}
      </section>

      <section className="panneau" aria-labelledby="bon-lignes">
        <h2 id="bon-lignes" className="panneau-titre">
          {t('achats.editeur.produits')}
        </h2>
        <DataTable<LigneBonDto>
          legende={t('achats.editeur.produits')}
          lignes={bon.lignes}
          cleLigne={(l) => l.id}
          vide={<p className="muet">{t('achats.editeur.vide')}</p>}
          colonnes={[
            {
              cle: 'produit',
              titre: t('achats.editeur.produit'),
              rendu: (l) => (
                <div className="cellule-produit">
                  <strong>{l.produitNom}</strong>
                  <span>
                    <span className="code">{l.produitCode}</span>
                    {l.formeDosage ? `, ${l.formeDosage}` : ''}
                  </span>
                </div>
              ),
            },
            { cle: 'commande', titre: t('achats.detail.commande'), rendu: (l) => qte(l, l.quantiteUnites) },
            { cle: 'recu', titre: t('achats.detail.recu'), rendu: (l) => (l.recuUnites === 0 ? vide : qte(l, l.recuUnites)) },
            {
              cle: 'reste',
              titre: t('achats.detail.reste'),
              rendu: (l) =>
                l.resteUnites === 0 ? <Badge ton="succes">{t('achats.detail.complet')}</Badge> : qte(l, l.resteUnites),
            },
          ]}
        />
      </section>

      <section className="panneau" aria-labelledby="bon-receptions">
        <h2 id="bon-receptions" className="panneau-titre">
          {t('achats.detail.receptions')}
        </h2>
        {bon.receptions.length === 0 ? (
          <p className="muet">{t('achats.detail.aucuneReception')}</p>
        ) : (
          <ul className="bon-receptions">
            {bon.receptions.map((r) => (
              <li key={r.id}>
                <Link to={`/receptions/${r.id}`} className="code">
                  {r.numero}
                </Link>
                <span className="muet">{formatDate(r.dateReception)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={confirmation !== null}
        titre={t(confirmation === 'annuler' ? 'achats.detail.annulerTitre' : 'achats.detail.cloturerTitre')}
        message={
          confirmation === 'annuler'
            ? t('achats.detail.annulerMessage', { numero: bon.numero, fournisseur: bon.fournisseurNom ?? '' })
            : t('achats.detail.cloturerMessage', { numero: bon.numero })
        }
        libelleConfirmer={t(confirmation === 'annuler' ? 'achats.detail.annuler' : 'achats.detail.cloturer')}
        danger={confirmation === 'annuler'}
        enCours={enCours}
        onConfirmer={confirmer}
        onAnnuler={() => setConfirmation(null)}
      />
    </>
  )
}
