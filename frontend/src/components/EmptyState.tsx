import type { ReactNode } from 'react'

/** Écran vide : dit ce qui manque et propose l'action pour commencer. */
export default function EmptyState({ titre, texte, action }: { titre: ReactNode; texte?: ReactNode; action?: ReactNode }) {
  return (
    <div className="vide">
      <p className="vide-titre">{titre}</p>
      {texte && <p className="vide-texte">{texte}</p>}
      {action && <div className="vide-action">{action}</div>}
    </div>
  )
}
