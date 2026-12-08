import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

type Props = {
  open: boolean
  titre: ReactNode
  onClose: () => void
  children: ReactNode
  pied?: ReactNode
  taille?: 'normale' | 'large'
}

const FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Fenêtre modale : Échap ferme, le focus reste dans la fenêtre et revient ensuite à l'élément d'origine. */
export default function Modal({ open, titre, onClose, children, pied, taille = 'normale' }: Props) {
  const { t } = useTranslation()
  const idTitre = useId()
  const boite = useRef<HTMLDivElement>(null)
  const fermer = useRef(onClose)
  fermer.current = onClose
  // Élément à qui rendre le focus. Noté au rendu d'ouverture : un champ autoFocus de la fenêtre
  // prend le focus avant les effets, il serait alors pris pour l'élément d'origine.
  const [etaitOuvert, setEtaitOuvert] = useState(false)
  const [origine, setOrigine] = useState<HTMLElement | null>(null)
  if (open !== etaitOuvert) {
    setEtaitOuvert(open)
    if (open) setOrigine(document.activeElement as HTMLElement | null)
  }

  // Champ de la fenêtre qui avait pris le focus (autoFocus) : en mode strict, l'effet est rejoué
  // après avoir rendu le focus à l'origine, il faut alors le lui redonner.
  const cible = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    const actif = document.activeElement as HTMLElement | null
    if (actif && boite.current?.contains(actif)) cible.current = actif
    const garde = cible.current && boite.current?.contains(cible.current) ? cible.current : null
    ;(garde ?? boite.current?.querySelector<HTMLElement>(FOCUSABLES) ?? boite.current)?.focus()
    function touche(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        fermer.current()
      } else if (e.key === 'Tab' && boite.current) {
        const elements = [...boite.current.querySelectorAll<HTMLElement>(FOCUSABLES)]
        if (elements.length === 0) return
        const [debut, fin] = [elements[0], elements[elements.length - 1]]
        if (e.shiftKey && document.activeElement === debut) {
          e.preventDefault()
          fin.focus()
        } else if (!e.shiftKey && document.activeElement === fin) {
          e.preventDefault()
          debut.focus()
        }
      }
    }
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('keydown', touche)
      origine?.focus()
    }
  }, [open, origine])

  if (!open) return null
  return createPortal(
    <div className="modal-voile" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={boite}
        className={`modal modal-${taille}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitre}
        tabIndex={-1}
      >
        <header className="modal-entete">
          <h2 id={idTitre}>{titre}</h2>
          <button type="button" className="modal-fermer" onClick={onClose} aria-label={t('commun.fermer')}>
            ×
          </button>
        </header>
        <div className="modal-corps">{children}</div>
        {pied && <footer className="modal-pied">{pied}</footer>}
      </div>
    </div>,
    document.body,
  )
}
