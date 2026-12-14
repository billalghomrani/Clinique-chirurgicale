import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import MatriceStockPage from './MatriceStockPage'

describe('MatriceStockPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('montre le stock de chaque pharmacie et ne garde que les produits sous le seuil', async () => {
    const fetchMock = mockFetch({
      'GET /api/categories': () => json(200, []),
      'GET /api/stock/matrice': () =>
        json(200, {
          emplacements: [
            { id: 1, nom: 'Pharmacie centrale', type: 'CENTRAL' },
            { id: 5, nom: 'Bloc 1', type: 'SATELLITE' },
          ],
          lignes: [
            {
              produitId: 8,
              code: 'P-008',
              nom: 'Sérum physiologique',
              uniteBase: 'flacon',
              disponibleTotal: 120,
              reserve: 10,
              transit: 5,
              quarantaine: 0,
              cellules: [
                { emplacementId: 1, disponible: 120, perime: 2, bloque: 0, seuilMin: 50, etat: 'OK' },
                { emplacementId: 5, disponible: 0, perime: 0, bloque: 0, seuilMin: 20, etat: 'RUPTURE' },
              ],
            },
          ],
          total: 1,
          page: 0,
          size: 25,
        }),
    })
    rendre(<MatriceStockPage />, { route: '/stock-pharmacies' })
    const ligne = (await screen.findByRole('link', { name: 'Sérum physiologique' })).closest('tr')!
    const cellules = within(ligne).getAllByRole('cell')
    expect(cellules[0]).toHaveTextContent('120seuil 502 périmé')
    expect(cellules[1]).toHaveTextContent('0 (rupture)seuil 20')
    expect(cellules[3]).toHaveTextContent('10')

    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Sous le seuil dans au moins une pharmacie' }))
    await waitFor(() =>
      expect(appels(fetchMock, 'GET', '/api/stock/matrice').some(([u]) => String(u).includes('alerte=true'))).toBe(true),
    )
  })
})
