import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import fr from '../i18n/fr.json'
import { useErrorMessage } from './useErrorMessage'

describe('useErrorMessage', () => {
  const message = () => renderHook(() => useErrorMessage()).result.current

  it('traduit le code du serveur', () => {
    expect(message()(new ApiError(409, 'PRODUIT_CODE_EXISTE'))).toBe(fr.erreurs.PRODUIT_CODE_EXISTE)
  })

  it('code inconnu : reprend le détail du serveur', () => {
    expect(message()(new ApiError(400, 'CODE_JAMAIS_VU', 'x'))).toBe('x')
  })

  it('code inconnu sans détail : message générique', () => {
    expect(message()(new ApiError(400, 'CODE_JAMAIS_VU'))).toBe(fr.erreurs.INCONNUE)
  })

  it('panne réseau', () => {
    expect(message()(new TypeError('Failed to fetch'))).toBe(fr.erreurs.RESEAU)
  })
})
