import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import { useErrorMessage } from '../../components/useErrorMessage'
import { useProduits, type ProduitDto } from './api'
import './produits.css'

type Props = { libelleAction: string; enCours?: boolean; onChoisir: (p: ProduitDto) => void }

/** Recherche d'un produit actif : ligne de réception, code à rattacher, tarif d'un fournisseur. */
export default function ChoixProduit({ libelleAction, enCours, onChoisir }: Props) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim())
  const assez = q.length >= 2
  const produits = useProduits({ q: assez ? q : undefined, actif: true, size: 8 })

  return (
    <div className="choix-produit">
      <Field label={t('reception.choix.rechercher')}>
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder={t('reception.choix.rechercheAide')}
          autoFocus
          autoComplete="off"
        />
      </Field>
      {!assez && <p className="muet">{t('reception.choix.saisir')}</p>}
      {assez && produits.isError && <p className="message-erreur">{message(produits.error)}</p>}
      {assez && produits.data && produits.data.content.length === 0 && (
        <p className="muet">{t('reception.choix.aucun')}</p>
      )}
      {assez && produits.data && produits.data.content.length > 0 && (
        <ul className="choix-produit-liste">
          {produits.data.content.map((p) => (
            <li key={p.id}>
              <div className="cellule-produit">
                <strong>{p.nom}</strong>
                <span>
                  <span className="code">{p.code}</span>
                  {p.formeDosage ? `, ${p.formeDosage}` : ''}
                </span>
              </div>
              <Button taille="petite" onClick={() => onChoisir(p)} disabled={enCours} aria-label={`${libelleAction} ${p.nom}`}>
                {libelleAction}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
