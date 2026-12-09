import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import Badge from '../../components/Badge'
import type { BonDto } from '../achats/api'
import { quantiteLisible } from '../achats/quantites'
import type { LigneComparee } from './comparaisonBon'

/** Ce que le bon demandait, ce qui est déjà arrivé, ce que ce colis apporte et ce qui restera attendu. */
export default function PanneauBon({ bon, lignes }: { bon: BonDto; lignes: LigneComparee[] }) {
  const { t } = useTranslation()
  const qte = (l: LigneComparee, n: number) =>
    n === 0 ? <span className="muet">—</span> : quantiteLisible(t, n, l.unitesParBoite, l.uniteBase)
  const titre = `panneau-bon-${bon.id}`

  return (
    <section className="panneau panneau-bon" aria-labelledby={titre}>
      <div className="panneau-bon-entete">
        <h2 id={titre}>{t('reception.bon.titre', { numero: bon.numero })}</h2>
        <Link to={`/achats/${bon.id}`} target="_blank" rel="noreferrer">
          {t('reception.bon.voir')}
        </Link>
      </div>
      <div className="table-conteneur">
        <table className="table table-bon-reception">
          <thead>
            <tr>
              <th scope="col">{t('reception.bon.produit')}</th>
              <th scope="col">{t('reception.bon.commande')}</th>
              <th scope="col">{t('reception.bon.dejaRecu')}</th>
              <th scope="col">{t('reception.bon.maintenant')}</th>
              <th scope="col">{t('reception.bon.reste')}</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.produitId} className={l.maintenant > 0 ? 'ligne-recue' : undefined}>
                <th scope="row">{l.produitNom}</th>
                <td>{qte(l, l.commande)}</td>
                <td>{qte(l, l.dejaRecu)}</td>
                <td>
                  <strong>{qte(l, l.maintenant)}</strong>
                </td>
                <td>
                  {l.depasse ? (
                    <Badge ton="alerte">{t('reception.bon.depasse')}</Badge>
                  ) : l.reste === 0 ? (
                    <Badge ton="succes">{t('reception.bon.complet')}</Badge>
                  ) : (
                    qte(l, l.reste)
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
