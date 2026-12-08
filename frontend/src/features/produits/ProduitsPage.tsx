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
import { useProduits, type ProduitDto } from './api'
import './produits.css'

const TAILLE = 20

/** Écrans qui créent ou modifient des produits. */
export const ROLES_ECRITURE_PRODUIT = ['PHARMACIEN', 'PREPARATEUR'] as const

export default function ProduitsPage() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const navigate = useNavigate()
  const message = useErrorMessage()
  const categories = useCategories()
  const [recherche, setRecherche] = useState('')
  const [categorieId, setCategorieId] = useState('')
  const [inactifs, setInactifs] = useState(false)
  const [page, setPage] = useState(0)
  const q = useDebounce(recherche.trim())
  const produits = useProduits({
    q: q || undefined,
    categorieId: categorieId ? Number(categorieId) : undefined,
    actif: inactifs ? undefined : true,
    page,
    size: TAILLE,
  })
  const filtre = Boolean(q || categorieId)

  return (
    <>
      <div className="page-entete">
        <div>
          <h1>{t('produits.titre')}</h1>
          <p>{t('produits.intro')}</p>
        </div>
        {aRole(...ROLES_ECRITURE_PRODUIT) && (
          <Link className="btn btn-primary" to="/produits/nouveau">
            <Icone nom="plus" />
            {t('produits.nouveau')}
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
            placeholder={t('produits.rechercheAide')}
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
            checked={inactifs}
            onChange={(e) => {
              setInactifs(e.target.checked)
              setPage(0)
            }}
          />
          {t('produits.inclureInactifs')}
        </label>
      </div>
      {produits.isError && <p className="message-erreur">{message(produits.error)}</p>}
      {produits.data && (
        <>
          <DataTable<ProduitDto>
            legende={t('produits.titre')}
            lignes={produits.data.content}
            cleLigne={(p) => p.id}
            onLigne={(p) => navigate(`/produits/${p.id}`)}
            vide={
              <EmptyState
                titre={filtre ? t('produits.aucunResultat') : t('produits.vide')}
                texte={filtre ? undefined : t('produits.videTexte')}
              />
            }
            colonnes={[
              { cle: 'code', titre: t('produits.code'), largeur: '8rem', rendu: (p) => <span className="code-produit">{p.code}</span> },
              {
                cle: 'nom',
                titre: t('produits.nom'),
                rendu: (p) => (
                  <div className="cellule-produit">
                    <strong>{p.nom}</strong>
                    {p.formeDosage && <span>{p.formeDosage}</span>}
                  </div>
                ),
              },
              { cle: 'categorie', titre: t('produits.categorie'), rendu: (p) => p.categorieNom },
              {
                cle: 'unite',
                titre: t('produits.unite'),
                rendu: (p) => (p.unitesParBoite > 1 ? `${p.uniteBase}, ${t('produits.parBoite', { n: p.unitesParBoite })}` : p.uniteBase),
              },
              { cle: 'seuil', titre: t('produits.seuilMin'), alignement: 'end', rendu: (p) => formatNombre(p.seuilMin) },
              { cle: 'prix', titre: t('produits.prixAchatCourt'), alignement: 'end', rendu: (p) => formatMontant(p.prixAchat) },
              ...(inactifs
                ? [{ cle: 'statut', titre: t('commun.statut'), rendu: (p: ProduitDto) => (p.actif ? null : <Badge>{t('commun.inactif')}</Badge>) }]
                : []),
            ]}
          />
          <Pagination page={page} total={produits.data.total} size={TAILLE} onPage={setPage} />
        </>
      )}
    </>
  )
}
