import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import { useErrorMessage } from '../../components/useErrorMessage'
import { quantiteLisible } from '../achats/quantites'
import { useProduitsDemandables, type ProduitDemandableDto } from './api'

/** Recherche d'un produit à demander, avec la quantité disponible à la pharmacie centrale. */
export default function ChoixProduitDemande({ onChoisir }: { onChoisir: (p: ProduitDemandableDto) => void }) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const assez = q.length >= 2
  const produits = useProduitsDemandables(assez ? q : '')

  function choisir(p: ProduitDemandableDto) {
    setRecherche('')
    onChoisir(p)
  }

  return (
    <div className="choix-demande">
      <Field label={t('demandes.editeur.ajouterProduit')} hint={t('demandes.editeur.ajouterAide')}>
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setRecherche('')}
          placeholder={t('demandes.editeur.recherchePlaceholder')}
          autoComplete="off"
        />
      </Field>
      {assez && recherche.trim() !== '' && (
        <div className="choix-demande-resultats">
          {produits.isPending && <p className="muet">{t('commun.chargement')}</p>}
          {produits.isError && <p className="message-erreur">{message(produits.error)}</p>}
          {produits.data?.length === 0 && <p className="muet">{t('demandes.editeur.aucunProduit')}</p>}
          {produits.data && produits.data.length > 0 && (
            <ul className="choix-demande-liste">
              {produits.data.map((p) => (
                <li key={p.produitId}>
                  <div className="cellule-produit">
                    <strong>{p.nom}</strong>
                    <span>
                      <span className="code">{p.code}</span>
                      {p.formeDosage ? `, ${p.formeDosage}` : ''}
                    </span>
                  </div>
                  <span className={p.quantiteCentrale > 0 ? 'choix-demande-stock' : 'choix-demande-stock rupture'}>
                    {t('demandes.editeur.stockCentralDe', {
                      quantite: quantiteLisible(t, p.quantiteCentrale, p.unitesParBoite, p.uniteBase),
                    })}
                  </span>
                  <Button taille="petite" onClick={() => choisir(p)} aria-label={`${t('demandes.editeur.ajouter')} ${p.nom}`}>
                    {t('demandes.editeur.ajouter')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
