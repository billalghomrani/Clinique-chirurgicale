import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import StockPage from './StockPage'

const GANTS = {
  produitId: 7,
  code: 'P00007',
  nom: 'Gants chirurgicaux stériles T7,5',
  uniteBase: 'paire',
  quantiteCentrale: 120,
  quantiteTransit: 30,
  quantiteTotale: 180,
  valeurCentrale: 5760,
  prochainePeremption: '2029-01-31',
  seuilMin: 300,
  sousSeuil: true,
}
const CEFAZOLINE = {
  produitId: 1,
  code: 'P00001',
  nom: 'Céfazoline',
  uniteBase: 'flacon',
  quantiteCentrale: 500,
  quantiteTransit: 0,
  quantiteTotale: 500,
  valeurCentrale: 92500,
  prochainePeremption: '2029-12-31',
  seuilMin: 100,
  sousSeuil: false,
}

const page = (content: unknown[]) => ({ content, total: content.length, page: 0, size: 20 })

describe('StockPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('signale le produit sous le seuil', async () => {
    mockFetch({
      'GET /api/categories': () => json(200, []),
      'GET /api/stock': () => json(200, page([GANTS, CEFAZOLINE])),
    })
    rendre(<StockPage />)

    const ligneGants = (await screen.findByText(GANTS.nom)).closest('tr')!
    const ligneCefazoline = screen.getByText(CEFAZOLINE.nom).closest('tr')!
    expect(within(ligneGants).getByText('Sous le seuil')).toBeInTheDocument()
    expect(within(ligneCefazoline).queryByText('Sous le seuil')).not.toBeInTheDocument()
  })

  it('le filtre « sous le seuil » interroge le serveur avec sousSeuil=true', async () => {
    const fetchMock = mockFetch({
      'GET /api/categories': () => json(200, []),
      'GET /api/stock': (_init, url) => json(200, page(url.searchParams.get('sousSeuil') === 'true' ? [GANTS] : [GANTS, CEFAZOLINE])),
    })
    rendre(<StockPage />)
    const user = userEvent.setup()
    expect(await screen.findByText(CEFAZOLINE.nom)).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Sous le seuil uniquement' }))

    await vi.waitFor(() => expect(screen.queryByText(CEFAZOLINE.nom)).not.toBeInTheDocument())
    const urls = fetchMock.mock.calls.map(([u]) => new URL(String(u), 'http://localhost'))
    expect(urls.some((u) => u.pathname === '/api/stock' && u.searchParams.get('sousSeuil') === 'true')).toBe(true)
  })

  it('montre la quantité en transit entre la centrale et le total', async () => {
    mockFetch({
      'GET /api/categories': () => json(200, []),
      'GET /api/stock': () => json(200, page([GANTS])),
    })
    rendre(<StockPage />)

    const ligne = (await screen.findByText(GANTS.nom)).closest('tr')!
    const titres = screen.getAllByRole('columnheader').map((th) => th.textContent)
    const transit = titres.indexOf('En transit')
    expect(transit).toBe(titres.indexOf('Pharmacie centrale') + 1)
    expect(titres.indexOf('Total')).toBeGreaterThan(transit)
    expect(within(ligne).getAllByRole('cell')[transit]).toHaveTextContent('30')
  })
})
