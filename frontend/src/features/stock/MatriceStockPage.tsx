import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatNombre } from '../../format'
import { useMatrice, type CelluleMatrice } from '../alertes/api'
import { useCategories } from '../parametres/api'
import './stock.css'

const TAILLE = 25

/** Stock d'une pharmacie : rouge en rupture, orange sous le seuil ; périmé et bloqué en dessous. */
function Cellule({ c }: { c: CelluleMatrice | undefined }) {
  const { t } = useTranslation()
  if (!c) return <span className="muet">—</span>
  const classe = c.etat === 'RUPTURE' ? 'matrice-cellule rupture' : c.etat === 'FAIBLE' ? 'matrice-cellule faible' : 'matrice-cellule'
  return (
    <span className={classe}>
      <strong>{formatNombre(c.disponible)}</strong>
      {c.etat === 'RUPTURE' && <span className="visually-hidden"> {t('matrice.rupture')}</span>}
      {c.etat === 'FAIBLE' && <span className="visually-hidden"> {t('matrice.faible')}</span>}
      {c.seuilMin > 0 && <span className="sous-texte">{t('matrice.seuil', { seuil: formatNombre(c.seuilMin) })}</span>}
      {c.perime > 0 && <span className="sous-texte">{t('matrice.perime', { quantite: formatNombre(c.perime) })}</span>}
      {c.bloque > 0 && <span className="sous-texte">{t('matrice.bloque', { quantite: formatNombre(c.bloque) })}</span>}
    </span>
  )
}

/**
 * Stock de toutes les pharmacies sur un seul écran (cahier des charges §4) : une ligne par produit, une colonne
 * par pharmacie, plus le stock réservé aux demandes validées, en transit et en quarantaine.
 */
export default function MatriceStockPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const categories = useCategories()
  const [recherche, setRecherche] = useState('')
  const [categorieId, setCategorieId] = useState('')
  const [alerte, setAlerte] = useState(false)
  const [page, setPage] = useState(0)
  const q = useDebounce(recherche.trim())
  const matrice = useMatrice({ q: q || undefined, categorieId: categorieId ? Number(categorieId) : undefined, alerte }, page, TAILLE)
  const d = matrice.data

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('matrice.titre')}</h1>
          <p>{t('matrice.intro')}</p>
        </div>
      </div>
      <div className="barre-filtres">
        <Field label={t('commun.rechercher')}>
          <input
            type="search"
            value={recherche}
            onChange={(e) => {
              setRecherche(e.target.value)
              setPage(0)
            }}
            placeholder={t('stock.rechercheAide')}
          />
        </Field>
        <Field label={t('produits.categorie')}>
          <select
            value={categorieId}
            onChange={(e) => {
              setCategorieId(e.target.value)
              setPage(0)
            }}
          >
            <option value="">{t('produits.toutesCategories')}</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Field>
        <label className="case">
          <input
            type="checkbox"
            checked={alerte}
            onChange={(e) => {
              setAlerte(e.target.checked)
              setPage(0)
            }}
          />
          {t('matrice.alerteUniquement')}
        </label>
      </div>

      {matrice.isPending && <p role="status">{t('commun.chargement')}</p>}
      {matrice.isError && <p className="message-erreur">{message(matrice.error)}</p>}
      {d &&
        (d.lignes.length === 0 ? (
          <div className="table-vide">
            <EmptyState titre={t('matrice.vide')} />
          </div>
        ) : (
          <>
            <div className="table-conteneur">
              <table className="table matrice">
                <caption className="visually-hidden">{t('matrice.titre')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('matrice.produit')}</th>
                    {d.emplacements.map((e) => (
                      <th key={e.id} scope="col" className="fin">
                        {e.nom}
                      </th>
                    ))}
                    <th scope="col" className="fin">
                      {t('matrice.total')}
                    </th>
                    <th scope="col" className="fin">
                      {t('matrice.reserve')}
                    </th>
                    <th scope="col" className="fin">
                      {t('matrice.transit')}
                    </th>
                    <th scope="col" className="fin">
                      {t('matrice.quarantaine')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {d.lignes.map((l) => (
                    <tr key={l.produitId}>
                      <th scope="row">
                        <div className="cellule-produit">
                          <Link to={`/stock/produits/${l.produitId}`}>{l.nom}</Link>
                          <span>
                            <span className="code">{l.code}</span> · {l.uniteBase}
                          </span>
                        </div>
                      </th>
                      {d.emplacements.map((e) => (
                        <td key={e.id} className="fin">
                          <Cellule c={l.cellules.find((c) => c.emplacementId === e.id)} />
                        </td>
                      ))}
                      <td className="fin">
                        <strong>{formatNombre(l.disponibleTotal)}</strong>
                      </td>
                      <td className="fin">{l.reserve > 0 ? formatNombre(l.reserve) : '—'}</td>
                      <td className="fin">{l.transit > 0 ? formatNombre(l.transit) : '—'}</td>
                      <td className="fin">{l.quarantaine > 0 ? formatNombre(l.quarantaine) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="sous-texte matrice-legende">{t('matrice.legende')}</p>
            <Pagination page={page} total={d.total} size={TAILLE} onPage={setPage} />
          </>
        ))}
    </>
  )
}
