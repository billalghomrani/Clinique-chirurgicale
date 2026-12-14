import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../test/fetchMock'
import { rendre } from '../test/rendu'
import AppLayout from './AppLayout'

describe('barre du haut et menu', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('montre les alertes à traiter, et retient le menu replié', async () => {
    mockFetch({
      'GET /api/etablissement': () => json(200, { nomCourt: 'Rose des Sables', logoVersion: 1 }),
      'GET /api/demandes/compteurs': () =>
        json(200, { aTraiter: 0, aReceptionner: 0, ecarts: 0, retours: 0, inventaires: 0, alertes: 4 }),
    })
    rendre(<AppLayout />, { role: 'PHARMACIEN', route: '/stock' })
    expect(await screen.findByRole('link', { name: 'Alertes : 4 à traiter' })).toHaveAttribute('href', '/alertes')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Replier le menu' }))
    expect(document.querySelector('.app')).toHaveClass('app--menu-reduit')
    expect(localStorage.getItem('pharmacie.menuReduit')).toBe('1')
    await user.click(screen.getByRole('button', { name: 'Déplier le menu' }))
    expect(localStorage.getItem('pharmacie.menuReduit')).toBe('0')
  })
})
