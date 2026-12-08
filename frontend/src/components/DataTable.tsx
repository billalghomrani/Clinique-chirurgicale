import type { Key, ReactNode } from 'react'

export type Colonne<T> = {
  cle: string
  titre: ReactNode
  rendu?: (ligne: T) => ReactNode
  alignement?: 'start' | 'end'
  largeur?: string
}

type Props<T> = {
  colonnes: Colonne<T>[]
  lignes: T[]
  vide: ReactNode
  cleLigne: (ligne: T) => Key
  onLigne?: (ligne: T) => void
  legende?: string
}

/** Tableau de données dense ; une ligne cliquable s'ouvre aussi au clavier (Entrée). */
export default function DataTable<T>({ colonnes, lignes, vide, cleLigne, onLigne, legende }: Props<T>) {
  if (lignes.length === 0) return <div className="table-vide">{vide}</div>

  return (
    <div className="table-conteneur">
      <table className="table">
        {legende && <caption className="visually-hidden">{legende}</caption>}
        <thead>
          <tr>
            {colonnes.map((c) => (
              <th key={c.cle} scope="col" className={c.alignement === 'end' ? 'fin' : undefined} style={{ inlineSize: c.largeur }}>
                {c.titre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne) => (
            <tr
              key={cleLigne(ligne)}
              className={onLigne ? 'cliquable' : undefined}
              tabIndex={onLigne ? 0 : undefined}
              onClick={onLigne ? () => onLigne(ligne) : undefined}
              onKeyDown={
                onLigne
                  ? (e) => {
                      if (e.key === 'Enter') onLigne(ligne)
                    }
                  : undefined
              }
            >
              {colonnes.map((c) => (
                <td key={c.cle} className={c.alignement === 'end' ? 'fin' : undefined}>
                  {c.rendu ? c.rendu(ligne) : String((ligne as Record<string, unknown>)[c.cle] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
