import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'
import '../i18n'

// Sous la charge de toute la suite, une réponse simulée peut arriver après la seconde d'attente par défaut des findBy/waitFor.
configure({ asyncUtilTimeout: 5000 })

afterEach(() => {
  cleanup()
  localStorage.clear()
})
