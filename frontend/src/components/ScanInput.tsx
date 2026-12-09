import { useImperativeHandle, useRef, useState, type FocusEvent, type KeyboardEvent, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import Icone from './Icone'

/** Séparateur de groupe GS1 (FNC1) que les lecteurs envoient en Ctrl+]. */
export const GS = '\u001D'

type Props = {
  onScan: (valeur: string) => void
  placeholder?: string
  garderFocus?: boolean
  disabled?: boolean
  label?: string
  /** Accès au champ, par exemple pour y remettre le curseur. */
  ref?: Ref<HTMLInputElement | null>
}

/**
 * Champ de lecture de codes-barres (le lecteur se comporte comme un clavier et termine par Entrée).
 * Garde le séparateur GS des codes GS1 à longueur variable.
 */
export default function ScanInput({ onScan, placeholder, garderFocus = false, disabled = false, label, ref }: Props) {
  const { t } = useTranslation()
  const [valeur, setValeur] = useState('')
  const champ = useRef<HTMLInputElement>(null)
  useImperativeHandle<HTMLInputElement | null, HTMLInputElement | null>(ref, () => champ.current, [])

  function touche(e: KeyboardEvent<HTMLInputElement>) {
    const input = e.currentTarget
    if (e.ctrlKey && (e.key === ']' || e.code === 'BracketRight' || e.key === GS)) {
      e.preventDefault()
      input.setRangeText(GS, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end')
      setValeur(input.value)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const lu = input.value.replace(/[\r\n]/g, '').trim()
      setValeur('')
      if (lu) onScan(lu)
    }
  }

  function sortie(e: FocusEvent<HTMLInputElement>) {
    // Un clic sur une zone non saisissable ne doit pas faire perdre le lecteur ; un autre champ, si.
    if (!garderFocus || e.relatedTarget) return
    setTimeout(() => {
      const actif = document.activeElement
      if (!actif || actif === document.body) champ.current?.focus()
    }, 0)
  }

  return (
    <label className="scan">
      <Icone nom="scan" className="scan-icone" />
      <span className="visually-hidden">{label ?? t('scan.label')}</span>
      <input
        ref={champ}
        className="scan-champ"
        value={valeur}
        onChange={(e) => setValeur(e.target.value)}
        onKeyDown={touche}
        onBlur={sortie}
        placeholder={placeholder ?? t('scan.placeholder')}
        disabled={disabled}
        autoFocus={garderFocus}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="go"
      />
    </label>
  )
}
