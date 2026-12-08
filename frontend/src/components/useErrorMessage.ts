import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/client'

/** Message à afficher pour une erreur : traduction du code serveur, sinon son détail, sinon un message générique. */
export function useErrorMessage(): (e: unknown) => string {
  const { t, i18n } = useTranslation()
  return useCallback(
    (e: unknown) => {
      if (e instanceof ApiError) {
        const cle = `erreurs.${e.code}`
        if (i18n.exists(cle)) return t(cle)
        return e.detail ?? t('erreurs.INCONNUE')
      }
      if (e instanceof TypeError) return t('erreurs.RESEAU')
      return t('erreurs.INCONNUE')
    },
    [t, i18n],
  )
}
