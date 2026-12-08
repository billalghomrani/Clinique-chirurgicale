import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import Button from './Button'
import Modal from './Modal'

type Props = {
  open: boolean
  titre: ReactNode
  message: ReactNode
  libelleConfirmer: string
  danger?: boolean
  enCours?: boolean
  onConfirmer: () => void
  onAnnuler: () => void
}

/** Demande de confirmation avant une action importante ; le bouton dit exactement ce qui va se passer. */
export default function ConfirmDialog({ open, titre, message, libelleConfirmer, danger, enCours, onConfirmer, onAnnuler }: Props) {
  const { t } = useTranslation()
  return (
    <Modal
      open={open}
      titre={titre}
      onClose={onAnnuler}
      pied={
        <>
          <Button onClick={onAnnuler}>{t('commun.annuler')}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirmer} disabled={enCours}>
            {libelleConfirmer}
          </Button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  )
}
