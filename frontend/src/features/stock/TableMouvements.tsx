import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { formatDateHeure, formatNombre } from '../../format'
import type { MouvementDto } from './api'
import { EtiquetteLot } from './affichage'

type Props = { mouvements: MouvementDto[]; sansProduit?: boolean; satellite?: boolean }

/**
 * Tableau des mouvements ; sansProduit quand l'écran est déjà celui d'un produit ;
 * satellite pour une pharmacie satellite (pas de fiche produit centrale, demandes sous /demandes).
 */
export default function TableMouvements({ mouvements, sansProduit, satellite }: Props) {
  const { t } = useTranslation()
  if (mouvements.length === 0) return <p className="muet">{t('mouvements.vide')}</p>
  return (
    <div className="table-conteneur">
      <table className="table">
        <caption className="visually-hidden">{t('mouvements.titre')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('mouvements.date')}</th>
            <th scope="col">{t('mouvements.type')}</th>
            {!sansProduit && <th scope="col">{t('mouvements.produit')}</th>}
            <th scope="col">{t('mouvements.lot')}</th>
            <th scope="col" className="fin">
              {t('mouvements.quantite')}
            </th>
            <th scope="col">{t('mouvements.trajet')}</th>
            <th scope="col">{t('mouvements.utilisateur')}</th>
            <th scope="col">{t('mouvements.document')}</th>
          </tr>
        </thead>
        <tbody>
          {mouvements.map((m) => (
            <tr key={m.id}>
              <td className="nowrap">{formatDateHeure(m.date)}</td>
              <td>{t(`mouvements.types.${m.type}`)}</td>
              {!sansProduit && (
                <td>{satellite ? m.produitNom : <Link to={`/stock/produits/${m.produitId}`}>{m.produitNom}</Link>}</td>
              )}
              <td>
                <EtiquetteLot numero={m.numeroLot} />
              </td>
              <td className="fin code">{formatNombre(m.quantite)}</td>
              <td className="trajet">
                {t('mouvements.deVers', {
                  de: m.sourceNom ?? t('mouvements.exterieur'),
                  vers: m.destinationNom ?? t('mouvements.exterieur'),
                })}
              </td>
              <td>{m.utilisateur}</td>
              <td className="nowrap">
                {m.documentType === 'RECEPTION' && m.documentId != null && (
                  <Link to={`/receptions/${m.documentId}`}>{t('mouvements.voirReception')}</Link>
                )}
                {m.documentType === 'DEMANDE' && m.documentId != null && (
                  <Link to={satellite ? `/demandes/${m.documentId}` : `/demandes-pharmacies/${m.documentId}`}>
                    {t('mouvements.voirDemande')}
                  </Link>
                )}
                {m.documentType === 'SORTIE' && m.documentId != null && (
                  <Link to={satellite ? `/sorties/${m.documentId}` : `/sorties-pharmacies/${m.documentId}`}>
                    {t('mouvements.voirSortie')}
                  </Link>
                )}
                {m.documentType === 'RETOUR' && m.documentId != null && (
                  <Link to={satellite ? `/retours/${m.documentId}` : `/retours-pharmacies/${m.documentId}`}>
                    {t('mouvements.voirRetour')}
                  </Link>
                )}
                {m.documentType === 'INVENTAIRE' && m.documentId != null && (
                  <Link to={`/inventaires/${m.documentId}`}>{t('mouvements.voirInventaire')}</Link>
                )}
                {m.documentType === 'QUARANTAINE' && !satellite && (
                  <Link to="/quarantaine">{t('mouvements.voirQuarantaine')}</Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
