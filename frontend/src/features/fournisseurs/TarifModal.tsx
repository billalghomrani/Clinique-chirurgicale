import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Field from '../../components/Field'
import Modal from '../../components/Modal'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import ChoixProduit from '../produits/ChoixProduit'
import { CLE_TARIFS, enregistrerTarif, type TarifDto } from './api'

type ProduitChoisi = { id: number; nom: string; code: string; unitesParBoite: number }

type Props = {
  fournisseurId: number
  /** Tarif à modifier : le produit est alors fixé. */
  tarif?: TarifDto
  onClose: () => void
}

const PRIX = /^\d{1,10}([.,]\d{1,2})?$/

/** Ajout ou modification du prix indicatif d'une boîte chez un fournisseur. */
export default function TarifModal({ fournisseurId, tarif, onClose }: Props) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const formulaire = useId()
  const [produit, setProduit] = useState<ProduitChoisi | null>(
    tarif
      ? { id: tarif.produitId, nom: tarif.produitNom, code: tarif.produitCode, unitesParBoite: tarif.unitesParBoite }
      : null,
  )
  const [prix, setPrix] = useState(tarif ? String(tarif.prixBoite).replace('.', ',') : '')
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const prixValide = PRIX.test(prix.trim())

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    if (!produit || !prixValide) return
    setEnvoi(true)
    setErreur(null)
    try {
      await enregistrerTarif(fournisseurId, produit.id, Number(prix.trim().replace(',', '.')))
      await client.invalidateQueries({ queryKey: CLE_TARIFS(fournisseurId) })
      toast.succes(t('fournisseurs.tarifs.enregistre'))
      onClose()
    } catch (err) {
      setErreur(err)
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={tarif ? t('fournisseurs.tarifs.modifier') : t('fournisseurs.tarifs.nouveau')}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          {produit && (
            <Button type="submit" form={formulaire} variant="primary" disabled={envoi || !prixValide}>
              {t('commun.enregistrer')}
            </Button>
          )}
        </>
      }
    >
      {!produit ? (
        <ChoixProduit
          libelleAction={t('fournisseurs.tarifs.choisir')}
          onChoisir={(p) => setProduit({ id: p.id, nom: p.nom, code: p.code, unitesParBoite: p.unitesParBoite })}
        />
      ) : (
        <form id={formulaire} className="formulaire" onSubmit={soumettre}>
          <div className="tarif-produit">
            <div className="cellule-produit">
              <strong>{produit.nom}</strong>
              <span className="code">{produit.code}</span>
            </div>
            {!tarif && (
              <Button taille="petite" variant="ghost" onClick={() => setProduit(null)}>
                {t('fournisseurs.tarifs.autreProduit')}
              </Button>
            )}
          </div>
          <Field
            label={t('fournisseurs.tarifs.prix')}
            requis
            hint={t('fournisseurs.tarifs.prixAide', { count: produit.unitesParBoite })}
            error={prix.trim() !== '' && !prixValide ? t('fournisseurs.tarifs.prixInvalide') : null}
            className="champ-court"
          >
            <input value={prix} onChange={(e) => setPrix(e.target.value)} inputMode="decimal" placeholder="0,00" autoFocus />
          </Field>
          {erreur !== null && (
            <p className="message-erreur" role="alert">
              {message(erreur)}
            </p>
          )}
        </form>
      )}
    </Modal>
  )
}
