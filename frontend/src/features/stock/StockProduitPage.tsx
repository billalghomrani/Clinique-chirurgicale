import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Button from '../../components/Button'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatMontant } from '../../format'
import type { LigneEtiquette } from '../etiquettes/api'
import { ROLES_ECRITURE_PRODUIT, useProduit, type ProduitDto } from '../produits/api'
import EtiquettesDialog from '../receptions/EtiquettesDialog'
import { useMouvements, useStockProduit, type StockLotDto } from './api'
import { DatePeremption, EtiquetteLot, Quantite } from './affichage'
import TableMouvements from './TableMouvements'
import './stock.css'

export default function StockProduitPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const produit = useProduit(id)

  if (produit.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (produit.isError) {
    const introuvable = produit.error instanceof ApiError && produit.error.status === 404
    return (
      <div className="page-message">
        <p className="message-erreur">{introuvable ? t('produits.introuvable') : message(produit.error)}</p>
        <Link to="/stock">{t('stock.titre')}</Link>
      </div>
    )
  }
  return <Detail produit={produit.data} />
}

function Detail({ produit: p }: { produit: ProduitDto }) {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const message = useErrorMessage()
  const lots = useStockProduit(p.id)
  const mouvements = useMouvements({ produitId: p.id, size: 10 })
  const [aImprimer, setAImprimer] = useState<LigneEtiquette | null>(null)
  const peutImprimer = aRole(...ROLES_ECRITURE_PRODUIT)

  const liste = lots.data ?? []
  const central = liste.filter((l) => l.emplacementType === 'CENTRAL')
  const qCentrale = central.reduce((s, l) => s + l.quantite, 0)
  const qTotale = liste.reduce((s, l) => s + l.quantite, 0)
  const valeur = central.reduce((s, l) => s + l.quantite * l.prixAchatUnitaire, 0)

  const reimprimer = (l: StockLotDto) =>
    setAImprimer({
      cle: `${l.lotId}-${l.emplacementId}`,
      lotId: l.lotId,
      produitNom: p.nom,
      numeroLot: l.numeroLot,
      datePeremption: l.datePeremption,
      nombre: Math.max(1, Math.ceil(l.quantite / p.unitesParBoite)),
      requise: true,
    })

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/stock">{t('stock.titre')}</Link>
          </p>
          <h1>{p.nom}</h1>
          <p>
            <span className="code">{p.code}</span>
            {p.formeDosage ? `, ${p.formeDosage}` : ''}
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn btn-secondary" to={`/produits/${p.id}`}>
            {t('stock.ficheProduit')}
          </Link>
        </div>
      </div>

      <section className="panneau" aria-labelledby="titre-lots">
        {lots.isPending && <p role="status">{t('commun.chargement')}</p>}
        {lots.data && (
          <dl className="fiche resume-stock">
            <div>
              <dt>{t('stock.centraleResume')}</dt>
              <dd>
                <Quantite n={qCentrale} unite={p.uniteBase} />
              </dd>
            </div>
            <div>
              <dt>{t('stock.totalResume')}</dt>
              <dd>
                <Quantite n={qTotale} unite={p.uniteBase} />
              </dd>
            </div>
            <div>
              <dt>{t('produits.seuilMin')}</dt>
              <dd>
                <Quantite n={p.seuilMin} unite={p.uniteBase} />
              </dd>
            </div>
            <div>
              <dt>{t('stock.valeurResume')}</dt>
              <dd>{formatMontant(valeur)}</dd>
            </div>
          </dl>
        )}
        <h2 id="titre-lots" className="panneau-titre">
          {t('stock.lots')}
        </h2>
        {lots.isError && <p className="message-erreur">{message(lots.error)}</p>}
        {lots.data && liste.length === 0 && <p className="muet">{t('stock.lotsVide')}</p>}
        {liste.length > 0 && (
          <div className="table-conteneur">
            <table className="table">
              <caption className="visually-hidden">{t('stock.lots')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('reception.lot')}</th>
                  <th scope="col">{t('reception.peremption')}</th>
                  <th scope="col">{t('stock.emplacement')}</th>
                  <th scope="col" className="fin">
                    {t('reception.quantite')}
                  </th>
                  <th scope="col" className="fin">
                    {t('stock.coutUnitaire')}
                  </th>
                  {peutImprimer && (
                    <th scope="col">
                      <span className="visually-hidden">{t('commun.actions')}</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {liste.map((l) => (
                  <tr key={`${l.lotId}-${l.emplacementId}`}>
                    <td>
                      <EtiquetteLot numero={l.numeroLot} datePeremption={l.datePeremption} />
                    </td>
                    <td>
                      <DatePeremption iso={l.datePeremption} />
                    </td>
                    <td>{l.emplacementType === 'CENTRAL' ? <strong>{l.emplacementNom}</strong> : l.emplacementNom}</td>
                    <td className="fin">
                      <Quantite n={l.quantite} unite={p.uniteBase} />
                    </td>
                    <td className="fin">{formatMontant(l.prixAchatUnitaire)}</td>
                    {peutImprimer && (
                      <td className="fin">
                        <Button
                          taille="petite"
                          variant="ghost"
                          onClick={() => reimprimer(l)}
                          aria-label={t('stock.reimprimerLot', {
                            lot: l.numeroLot,
                            emplacement: l.emplacementNom,
                          })}
                        >
                          {t('stock.reimprimer')}
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panneau" aria-labelledby="titre-mouvements">
        <div className="entete-section">
          <h2 id="titre-mouvements" className="panneau-titre">
            {t('stock.derniersMouvements')}
          </h2>
          <Link to={`/mouvements?produitId=${p.id}`}>{t('stock.tousMouvements')}</Link>
        </div>
        {mouvements.isError && <p className="message-erreur">{message(mouvements.error)}</p>}
        {mouvements.data && <TableMouvements mouvements={mouvements.data.content} sansProduit />}
      </section>

      {aImprimer && <EtiquettesDialog lignes={[aImprimer]} onFermer={() => setAImprimer(null)} />}
    </>
  )
}
