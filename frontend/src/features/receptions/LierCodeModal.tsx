import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate } from '../../format'
import { ajouterCodeFabricant, CLES_PRODUITS } from '../produits/api'
import ProduitForm from '../produits/ProduitForm'
import type { Decodage } from './api'
import ChoixProduit from '../produits/ChoixProduit'
import { afficherCode } from './codeAffiche'

type Props = {
  decodage: Decodage
  /** Le code est désormais connu : la page le scanne de nouveau pour ajouter la ligne. */
  onResolu: (valeurBrute: string) => void
  onAnnuler: () => void
}

/** Code-barres d'un produit inconnu : le rattacher à un produit existant, ou créer le produit. */
export default function LierCodeModal({ decodage, onResolu, onAnnuler }: Props) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const message = useErrorMessage()
  const [mode, setMode] = useState<'existant' | 'creer'>('existant')
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)
  const lu = [
    decodage.numeroLot && t('reception.lier.lotLu', { lot: decodage.numeroLot }),
    decodage.datePeremption && t('reception.lier.peremptionLue', { date: formatDate(decodage.datePeremption) }),
  ].filter(Boolean)

  async function lier(produitId: number) {
    setEnCours(true)
    setErreur(null)
    try {
      await ajouterCodeFabricant(produitId, decodage.valeurBrute)
      await client.invalidateQueries({ queryKey: CLES_PRODUITS.tous })
      onResolu(decodage.valeurBrute)
    } catch (e) {
      setErreur(e)
      setEnCours(false)
    }
  }

  return (
    <Modal open titre={t('reception.lier.titre')} onClose={onAnnuler} taille="large">
      <div className="formulaire">
        <p>{t('reception.lier.intro')}</p>
        <dl className="fiche">
          <div>
            <dt>{t('reception.lier.code')}</dt>
            <dd className="code">{afficherCode(decodage.valeurBrute)}</dd>
          </div>
          {lu.length > 0 && (
            <div>
              <dt>{t('reception.lier.luSurCode')}</dt>
              <dd>{lu.join(', ')}</dd>
            </div>
          )}
        </dl>
        <div className="bascule" role="group" aria-label={t('reception.lier.titre')}>
          <button type="button" aria-pressed={mode === 'existant'} onClick={() => setMode('existant')}>
            {t('reception.lier.existant')}
          </button>
          <button type="button" aria-pressed={mode === 'creer'} onClick={() => setMode('creer')}>
            {t('reception.lier.creer')}
          </button>
        </div>
        {mode === 'existant' ? (
          <>
            <ChoixProduit libelleAction={t('reception.lier.lier')} enCours={enCours} onChoisir={(p) => lier(p.id)} />
            {erreur !== null && (
              <p className="message-erreur" role="alert">
                {message(erreur)}
              </p>
            )}
            <div className="page-actions fin-actions">
              <Button onClick={onAnnuler}>{t('commun.annuler')}</Button>
            </div>
          </>
        ) : (
          <ProduitForm
            codeFabricantInitial={decodage.valeurBrute}
            onEnregistre={() => onResolu(decodage.valeurBrute)}
            onAnnuler={onAnnuler}
          />
        )}
      </div>
    </Modal>
  )
}
