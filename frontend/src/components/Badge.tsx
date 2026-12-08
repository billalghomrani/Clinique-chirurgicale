import type { ReactNode } from 'react'

export type Ton = 'neutre' | 'succes' | 'alerte' | 'danger' | 'info'

export default function Badge({ ton = 'neutre', children }: { ton?: Ton; children: ReactNode }) {
  return <span className={`badge badge-${ton}`}>{children}</span>
}
