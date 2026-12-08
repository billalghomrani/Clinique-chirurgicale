import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import ServicesPage from './ServicesPage'

describe('ServicesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('ajoute un bloc à un service puis recharge la liste', async () => {
    let unites: unknown[] = []
    const fetchMock = mockFetch({
      'GET /api/services': () =>
        json(200, [
          { id: 2, nom: 'Maternité', actif: true, unites: [] },
          { id: 3, nom: 'Chirurgie', actif: true, unites },
        ]),
      'POST /api/services/3/unites': () => {
        unites = [{ id: 10, nom: 'Bloc 1', actif: true, emplacementId: 5 }]
        return json(201, unites[0])
      },
    })
    rendre(<ServicesPage />, { role: 'ADMIN' })
    const user = userEvent.setup()

    const chirurgie = await screen.findByRole('region', { name: 'Chirurgie' })
    await user.click(within(chirurgie).getByRole('button', { name: 'Ajouter un bloc' }))
    const fenetre = screen.getByRole('dialog')
    await user.type(within(fenetre).getByLabelText(/Nom du bloc/), 'Bloc 1')
    await user.click(within(fenetre).getByRole('button', { name: 'Ajouter le bloc' }))

    expect(await within(chirurgie).findByText('Bloc 1')).toBeInTheDocument()
    const post = appels(fetchMock, 'POST', '/api/services/3/unites')
    expect(post).toHaveLength(1)
    expect((post[0][1] as RequestInit).body).toBe('{"nom":"Bloc 1"}')
    expect(appels(fetchMock, 'GET', '/api/services')).toHaveLength(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
