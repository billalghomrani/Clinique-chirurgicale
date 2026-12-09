import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Icone from '../../components/Icone'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatMontant, formatNombre } from '../../format'
import { ROLES_ECRITURE_PRODUIT } from '../produits/api'
import { DatePeremption, EtiquetteLot } from '../stock/affichage'
import '../stock/stock.css'
import { lignesEtiquettesReception, useReception, type ReceptionDto } from './api'
import EtiquettesDialog from './EtiquettesDialog'

export default function ReceptionDetailPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const reception = useReception(id)

  if (reception.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (reception.isError) {
    const introuvable = reception.error instanceof ApiError && reception.error.status === 404
    return (
      <div className="page-message">
        <p className="message-erreur">{introuvable ? t('receptions.introuvable') : message(reception.error)}</p>
        <Link to="/receptions">{t('receptions.retourListe')}</Link>
      </div>
    )
  }
  return <Detail reception={reception.data} />
}

function Detail({ reception: r }: { reception: ReceptionDto }) {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const [etiquettes, setEtiquettes] = useState(false)
  const total = r.lignes.reduce((s, l) => s + l.quantiteUnites * l.prixAchatUnitaire, 0)

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/receptions">{t('receptions.titre')}</Link>
          </p>
          <h1 className="code">{r.numero}</h1>
          <p>
            {r.fournisseurNom}, {formatDate(r.dateReception)}
          </p>
        </div>
        {aRole(...ROLES_ECRITURE_PRODUIT) && (
          <div className="page-actions">
            <Button variant="primary" onClick={() => setEtiquettes(true)}>
              <Icone nom="imprimer" />
              {t('receptions.imprimer')}
            </Button>
          </div>
        )}
      </div>

      <section className="panneau" aria-label={r.numero}>
        <dl className="fiche">
          <div>
            <dt>{t('receptions.fournisseur')}</dt>
            <dd>{r.fournisseurNom}</dd>
          </div>
          <div>
            <dt>{t('receptions.date')}</dt>
            <dd>{formatDate(r.dateReception)}</dd>
          </div>
          <div>
            <dt>{t('receptions.bonDemande')}</dt>
            <dd>
              {r.bonDemandeId !== null ? (
                <Link to={`/achats/${r.bonDemandeId}`} className="code">
                  {r.bonDemandeNumero}
                </Link>
              ) : (
                <span className="muet">{t('reception.sansBon')}</span>
              )}
            </dd>
          </div>
          <div>
            <dt>{t('reception.numeroBl')}</dt>
            <dd>{r.numeroBl ?? '—'}</dd>
          </div>
          <div>
            <dt>{t('receptions.enregistreePar')}</dt>
            <dd>{r.utilisateur}</dd>
          </div>
        </dl>
      </section>

      <div className="table-conteneur">
        <table className="table">
          <caption className="visually-hidden">{r.numero}</caption>
          <thead>
            <tr>
              <th scope="col">{t('reception.produit')}</th>
              <th scope="col">{t('reception.lot')}</th>
              <th scope="col">{t('reception.peremption')}</th>
              <th scope="col" className="fin">
                {t('receptions.quantite')}
              </th>
              <th scope="col" className="fin">
                {t('receptions.prixUnitaire')}
              </th>
              <th scope="col" className="fin">
                {t('reception.montant')}
              </th>
            </tr>
          </thead>
          <tbody>
            {r.lignes.map((l) => (
              <tr key={l.id}>
                <td>
                  <div className="cellule-produit">
                    <Link to={`/stock/produits/${l.produitId}`}>
                      <strong>{l.produitNom}</strong>
                    </Link>
                    <span>
                      <span className="code">{l.produitCode}</span>{' '}
                      <Badge>{t(`reception.sources.${l.codeSource}`)}</Badge>
                      {l.horsBon && (
                        <>
                          {' '}
                          <Badge ton="alerte">{t('reception.horsBon')}</Badge>
                        </>
                      )}
                    </span>
                  </div>
                </td>
                <td>
                  <EtiquetteLot numero={l.numeroLot} datePeremption={l.datePeremption} />
                </td>
                <td>
                  <DatePeremption iso={l.datePeremption} />
                </td>
                <td className="fin">
                  {formatNombre(l.quantiteUnites)}
                  <span className="sous-texte">{t('receptions.boites', { n: formatNombre(l.nombreBoites) })}</span>
                </td>
                <td className="fin">{formatMontant(l.prixAchatUnitaire)}</td>
                <td className="fin">{formatMontant(l.quantiteUnites * l.prixAchatUnitaire)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>{t('reception.total')}</td>
              <td className="fin">
                <strong>{formatMontant(total)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {etiquettes && <EtiquettesDialog lignes={lignesEtiquettesReception(r)} onFermer={() => setEtiquettes(false)} />}
    </>
  )
}
