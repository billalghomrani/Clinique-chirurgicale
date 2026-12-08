import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import Button from './Button'
import Field from './Field'
import { champsErreur } from './formulaire'
import Modal from './Modal'
import { useErrorMessage } from './useErrorMessage'

type Props = {
  titre: string
  libelleNom: string
  libelleBouton: string
  initial?: { nom: string; actif: boolean }
  onEnregistrer: (valeurs: { nom: string; actif: boolean }) => Promise<unknown>
  onClose: () => void
}

/** Fenêtre de saisie d'un nom (et de l'état actif en modification) : services, blocs, catégories. */
export default function NomModal({ titre, libelleNom, libelleBouton, initial, onEnregistrer, onClose }: Props) {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const [nom, setNom] = useState(initial?.nom ?? '')
  const [actif, setActif] = useState(initial?.actif ?? true)
  const [erreur, setErreur] = useState<unknown>(null)
  const [envoi, setEnvoi] = useState(false)
  const formulaire = useId()

  async function soumettre(e: FormEvent) {
    e.preventDefault()
    if (!nom.trim()) return
    setEnvoi(true)
    setErreur(null)
    try {
      await onEnregistrer({ nom: nom.trim(), actif })
      onClose()
    } catch (err) {
      setErreur(err)
      setEnvoi(false)
    }
  }

  return (
    <Modal
      open
      titre={titre}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button type="submit" form={formulaire} variant="primary" disabled={envoi || !nom.trim()}>
            {libelleBouton}
          </Button>
        </>
      }
    >
      <form id={formulaire} onSubmit={soumettre} className="formulaire">
        <Field label={libelleNom} requis error={champsErreur(erreur).nom}>
          <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={100} autoFocus />
        </Field>
        {initial && (
          <label className="case">
            <input type="checkbox" checked={actif} onChange={(e) => setActif(e.target.checked)} />
            {t('commun.actif')}
          </label>
        )}
        {erreur !== null && (
          <p className="message-erreur" role="alert">
            {message(erreur)}
          </p>
        )}
      </form>
    </Modal>
  )
}
