import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SeuilDto } from '../alertes/api'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import SeuilsPage from './SeuilsPage'

const seuil = (x: Partial<SeuilDto>): SeuilDto => ({
  produitId: 8,
  produitCode: 'P-008',
  produitNom: 'Sérum physiologique',
  categorie: 'Solutés',
  uniteBase: 'flacon',
  unitesParBoite: 1,
  emplacementId: 1,
  seuilMin: 50,
  seuilMax: null,
  personnalise: false,
  seuilProduit: 50,
  disponible: 30,
  consommation30j: 90,
  quantiteSuggeree: 70,
  etat: 'FAIBLE',
  ...x,
})

const PARAMETRES = { peremptionJours: 90, transfertJours: 2, ecartInventaireJours: 30, couvertureJours: 14 }
const EMPLACEMENTS = [
  { id: 1, type: 'CENTRAL', nom: 'Pharmacie centrale', actif: true },
  { id: 5, type: 'SATELLITE', nom: 'Bloc 1', actif: true },
]

describe('SeuilsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('règle le seuil d’un produit pour une pharmacie satellite', async () => {
    let corps: unknown = null
    const fetchMock = mockFetch({
      'GET /api/emplacements': () => json(200, EMPLACEMENTS),
      'GET /api/categories': () => json(200, []),
      'GET /api/parametres/alertes': () => json(200, PARAMETRES),
      'GET /api/seuils': (_, url) =>
        json(200, {
          content: url.searchParams.get('emplacementId') === '5' ? [seuil({ emplacementId: 5, seuilMin: 0, etat: 'SANS_SEUIL', quantiteSuggeree: 0 })] : [seuil({})],
          total: 1,
          page: 0,
          size: 50,
        }),
      'PUT /api/seuils/5/8': (init) => {
        corps = JSON.parse(String(init.body))
        return json(200, seuil({ emplacementId: 5, seuilMin: 10, seuilMax: 40, personnalise: true }))
      },
    })
    rendre(<SeuilsPage />, { role: 'PHARMACIEN', route: '/parametres/seuils' })
    expect(await screen.findByText('seuil de la fiche produit')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText('Pharmacie'), '5')
    expect(await screen.findByText('Sans seuil', { selector: '.badge' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Modifier les seuils de Sérum physiologique' }))
    const fenetre = screen.getByRole('dialog')
    const min = within(fenetre).getByLabelText(/Seuil minimum/)
    const max = within(fenetre).getByLabelText(/Stock maximum/)
    await user.clear(min)
    await user.type(min, '50')
    await user.type(max, '40')
    expect(within(fenetre).getByText('Le maximum doit être supérieur ou égal au minimum.')).toBeInTheDocument()
    expect(within(fenetre).getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    await user.clear(min)
    await user.type(min, '10')
    await user.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(appels(fetchMock, 'PUT', '/api/seuils/5/8')).toHaveLength(1))
    expect(corps).toEqual({ seuilMin: 10, seuilMax: 40 })
    // Le pharmacien voit les délais d'alerte sans pouvoir les changer.
    expect(screen.getByLabelText(/Péremption proche/)).toBeDisabled()
  })

  it("l'administrateur modifie les délais des alertes", async () => {
    let corps: unknown = null
    mockFetch({
      'GET /api/emplacements': () => json(200, EMPLACEMENTS),
      'GET /api/categories': () => json(200, []),
      'GET /api/seuils': () => json(200, { content: [], total: 0, page: 0, size: 50 }),
      'GET /api/parametres/alertes': () => json(200, PARAMETRES),
      'PUT /api/parametres/alertes': (init) => {
        corps = JSON.parse(String(init.body))
        return json(200, corps)
      },
    })
    rendre(<SeuilsPage />, { role: 'ADMIN', route: '/parametres/seuils' })
    const user = userEvent.setup()
    const champ = await screen.findByLabelText(/Péremption proche/)
    await waitFor(() => expect(champ).toHaveValue('90'))
    await user.clear(champ)
    await user.type(champ, '120')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(corps).toEqual({ ...PARAMETRES, peremptionJours: 120 }))
  })
})
