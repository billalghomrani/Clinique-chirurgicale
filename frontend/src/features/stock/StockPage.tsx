import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Icone from '../../components/Icone'
import Pagination from '../../components/Pagination'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatMontant, formatNombre } from '../../format'
import { useCategories } from '../parametres/api'
import { ROLES_ECRITURE_PRODUIT } from '../produits/api'
import { useStock, type StockProduitDto } from './api'
import { DatePeremption, Quantite } from './affichage'
import './stock.css'

const TAILLE = 20

export default function StockPage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const categories = useCategories()
  const [recherche, setRecherche] = useState('')
  const [categorieId, setCategorieId] = useState('')
  const [sousSeuil, setSousSeuil] = useState(false)
  const [page, setPage] = useState(0)
  const q = useDebounce(recherche.trim())
  const stock = useStock({
    q: q || undefined,
    categorieId: categorieId ? Number(categorieId) : undefined,
    sousSeuil: sousSeuil || undefined,
    page,
    size: TAILLE,
  })
  const filtre = Boolean(q || categorieId || sousSeuil)
  const peutRecevoir = aRole(...ROLES_ECRITURE_PRODUIT)

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('stock.titre')}</h1>
          <p>{t('stock.intro')}</p>
        </div>
        {peutRecevoir && (
          <Link className="btn btn-primary" to="/receptions/nouvelle">
            <Icone nom="reception" />
            {t('reception.nouvelle')}
          </Link>
        )}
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
            checked={sousSeuil}
            onChange={(e) => {
              setSousSeuil(e.target.checked)
              setPage(0)
            }}
          />
          {t('stock.sousSeuilUniquement')}
        </label>
      </div>
      {stock.isPending && <p role="status">{t('commun.chargement')}</p>}
      {stock.isError && <p className="message-erreur">{message(stock.error)}</p>}
      {stock.data && (
        <>
          <DataTable<StockProduitDto>
            legende={t('stock.titre')}
            lignes={stock.data.content}
            cleLigne={(s) => s.produitId}
            onLigne={(s) => navigate(`/stock/produits/${s.produitId}`)}
            vide={
              <EmptyState
                titre={filtre ? t('stock.aucunResultat') : t('stock.vide')}
                texte={filtre ? undefined : t('stock.videTexte')}
                action={
                  !filtre && peutRecevoir ? (
                    <Link className="btn btn-primary" to="/receptions/nouvelle">
                      {t('reception.nouvelle')}
                    </Link>
                  ) : undefined
                }
              />
            }
            colonnes={[
              { cle: 'code', titre: t('produits.code'), largeur: '7rem', rendu: (s) => <span className="code">{s.code}</span> },
              { cle: 'nom', titre: t('produits.nom'), rendu: (s) => <strong>{s.nom}</strong> },
              {
                cle: 'centrale',
                titre: t('stock.centrale'),
                alignement: 'end',
                rendu: (s) => (
                  <span className="quantite-alerte">
                    {s.sousSeuil && <Badge ton="alerte">{t('stock.sousSeuil')}</Badge>}
                    <Quantite n={s.quantiteCentrale} unite={s.uniteBase} />
                  </span>
                ),
              },
              {
                cle: 'transit',
                titre: t('stock.transit'),
                alignement: 'end',
                rendu: (s) => (s.quantiteTransit > 0 ? formatNombre(s.quantiteTransit) : <span className="muet">0</span>),
              },
              { cle: 'seuil', titre: t('produits.seuilMin'), alignement: 'end', rendu: (s) => formatNombre(s.seuilMin) },
              { cle: 'total', titre: t('stock.total'), alignement: 'end', rendu: (s) => formatNombre(s.quantiteTotale) },
              { cle: 'valeur', titre: t('stock.valeur'), alignement: 'end', rendu: (s) => formatMontant(s.valeurCentrale) },
              { cle: 'peremption', titre: t('stock.prochainePeremption'), rendu: (s) => <DatePeremption iso={s.prochainePeremption} /> },
            ]}
          />
          <Pagination page={page} total={stock.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}
