import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react'

type Props = {
  label: ReactNode
  error?: string | null
  hint?: ReactNode
  requis?: boolean
  className?: string
  /** Élément affiché à côté du champ (ex. bouton « Proposer »). */
  suffixe?: ReactNode
  children: ReactElement<Record<string, unknown>>
}

/** Libellé + champ + aide + erreur, reliés pour les lecteurs d'écran. */
export default function Field({ label, error, hint, requis, className, suffixe, children }: Props) {
  const id = useId()
  const idAide = hint ? `${id}-aide` : undefined
  const idErreur = error ? `${id}-erreur` : undefined
  const decrit = [idAide, idErreur].filter(Boolean).join(' ') || undefined
  const champ = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': decrit,
        'aria-required': requis || undefined,
      })
    : children

  return (
    <div className={['champ', className ?? ''].filter(Boolean).join(' ')}>
      <label htmlFor={id} className="champ-label">
        {label}
        {requis && <span aria-hidden="true"> *</span>}
      </label>
      {suffixe ? (
        <div className="champ-ligne">
          {champ}
          {suffixe}
        </div>
      ) : (
        champ
      )}
      {hint && (
        <p id={idAide} className="champ-aide">
          {hint}
        </p>
      )}
      {error && (
        <p id={idErreur} className="champ-erreur">
          {error}
        </p>
      )}
    </div>
  )
}
