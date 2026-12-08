import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type Message = { id: number; ton: 'succes' | 'erreur'; texte: string }

type ToastApi = { succes(texte: string): void; erreur(texte: string): void }

const ToastContext = createContext<ToastApi | null>(null)

const DUREE_MS = 4500
let suivant = 1

/** Notifications brèves en bas de l'écran : succès (annoncé poliment) et erreurs (annoncées tout de suite). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [messages, setMessages] = useState<Message[]>([])

  const retirer = useCallback((id: number) => setMessages((m) => m.filter((x) => x.id !== id)), [])
  const ajouter = useCallback(
    (ton: Message['ton'], texte: string) => {
      const id = suivant++
      setMessages((m) => [...m.slice(-3), { id, ton, texte }])
      setTimeout(() => retirer(id), ton === 'erreur' ? DUREE_MS * 2 : DUREE_MS)
    },
    [retirer],
  )
  const api = useMemo<ToastApi>(
    () => ({ succes: (x) => ajouter('succes', x), erreur: (x) => ajouter('erreur', x) }),
    [ajouter],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts">
        {messages.map((m) => (
          <div key={m.id} className={`toast toast-${m.ton}`} role={m.ton === 'erreur' ? 'alert' : 'status'}>
            <span>{m.texte}</span>
            <button type="button" className="toast-fermer" onClick={() => retirer(m.id)} aria-label={t('commun.fermer')}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast doit être utilisé dans <ToastProvider>')
  return api
}
