import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatMontant } from '../../format'
import type { LigneEtiquette } from '../etiquettes/api'
import { ROLES_ECRITURE_PRODUIT, useProduit, type ProduitDto } from '../produits/api'
import { CLES_QUARANTAINE, debloquerLot } from '../quarantaine/api'
import { BlocageModal, OperationModal, type LotCible } from '../quarantaine/QuarantainePage'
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
  const decideur = aRole('ADMIN', 'PHARMACIEN')
  const avecActions = peutImprimer || decideur
  const client = useQueryClient()
  const toast = useToast()
  const [aIsoler, setAIsoler] = useState<LotCible | null>(null)
  const [aBloquer, setABloquer] = useState<Omit<LotCible, 'uniteBase'> | null>(null)
  const [aDebloquer, setADebloquer] = useState<StockLotDto | null>(null)
  const [deblocage, setDeblocage] = useState(false)

  const liste = lots.data ?? []
  const central = liste.filter((l) => l.emplacementType === 'CENTRAL')
  const qCentrale = central.reduce((s, l) => s + l.quantite, 0)
  const qTotale = liste.reduce((s, l) => s + l.quantite, 0)
  const valeur = central.reduce((s, l) => s + l.quantite * l.prixAchatUnitaire, 0)

  /** Le blocage porte sur le lot entier : on le propose sur sa première ligne. */
  const premiereLigne = (l: StockLotDto) => liste.find((x) => x.lotId === l.lotId) === l
  const centraleDuLot = (lotId: number) => central.filter((x) => x.lotId === lotId).reduce((s, x) => s + x.quantite, 0)

  const debloquer = async () => {
    if (!aDebloquer) return
    setDeblocage(true)
    try {
      await debloquerLot(aDebloquer.lotId)
      await Promise.all([client.invalidateQueries({ queryKey: ['stock'] }), client.invalidateQueries({ queryKey: CLES_QUARANTAINE.tout })])
      toast.succes(t('quarantaine.deblocage.fait', { nom: p.nom, lot: aDebloquer.numeroLot }))
      setADebloquer(null)
    } catch (e) {
      toast.erreur(message(e))
    } finally {
      setDeblocage(false)
    }
  }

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
                  {avecActions && (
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
                      {l.bloque && (
                        <span className="sous-texte" title={l.motifBlocage ?? undefined}>
                          <Badge ton="danger">{t('quarantaine.bloque')}</Badge> {l.motifBlocage}
                        </span>
                      )}
                    </td>
                    <td>
                      <DatePeremption iso={l.datePeremption} />
                    </td>
                    <td>
                      {l.emplacementType === 'CENTRAL' ? (
                        <strong>{l.emplacementNom}</strong>
                      ) : l.emplacementType === 'QUARANTAINE' ? (
                        <Link to="/quarantaine">{l.emplacementNom}</Link>
                      ) : (
                        l.emplacementNom
                      )}
                    </td>
                    <td className="fin">
                      <Quantite n={l.quantite} unite={p.uniteBase} />
                    </td>
                    <td className="fin">{formatMontant(l.prixAchatUnitaire)}</td>
                    {avecActions && (
                      <td className="fin">
                        <div className="actions-lot">
                          {peutImprimer && (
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
                          )}
                          {decideur && l.emplacementType === 'CENTRAL' && (
                            <Button
                              taille="petite"
                              variant="ghost"
                              onClick={() =>
                                setAIsoler({
                                  lotId: l.lotId,
                                  produitNom: p.nom,
                                  lotNumero: l.numeroLot,
                                  quantiteMax: l.quantite,
                                  uniteBase: p.uniteBase,
                                })
                              }
                              aria-label={t('stock.isolerLot', { lot: l.numeroLot })}
                            >
                              {t('stock.isoler')}
                            </Button>
                          )}
                          {decideur && premiereLigne(l) && (
                            <Button
                              taille="petite"
                              variant="ghost"
                              onClick={() =>
                                l.bloque
                                  ? setADebloquer(l)
                                  : setABloquer({
                                      lotId: l.lotId,
                                      produitNom: p.nom,
                                      lotNumero: l.numeroLot,
                                      quantiteMax: centraleDuLot(l.lotId),
                                    })
                              }
                              aria-label={t(l.bloque ? 'stock.debloquerLot' : 'stock.bloquerLot', { lot: l.numeroLot })}
                            >
                              {l.bloque ? t('quarantaine.debloquer') : t('stock.bloquer')}
                            </Button>
                          )}
                        </div>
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
      {aIsoler && <OperationModal type="ISOLEMENT" lot={aIsoler} onClose={() => setAIsoler(null)} />}
      {aBloquer && <BlocageModal lot={aBloquer} onClose={() => setABloquer(null)} />}
      <ConfirmDialog
        open={aDebloquer !== null}
        titre={t('quarantaine.deblocage.titre')}
        message={aDebloquer ? t('quarantaine.deblocage.message', { nom: p.nom, lot: aDebloquer.numeroLot }) : ''}
        libelleConfirmer={t('quarantaine.debloquer')}
        enCours={deblocage}
        onConfirmer={debloquer}
        onAnnuler={() => setADebloquer(null)}
      />
    </>
  )
}
