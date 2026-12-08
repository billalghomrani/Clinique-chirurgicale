import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fr from '../../i18n/fr.json'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { ProduitDto } from './api'
import ProduitForm from './ProduitForm'

const CATEGORIES = [
  { id: 1, nom: 'Médicaments', actif: true },
  { id: 2, nom: 'Dispositifs médicaux', actif: true },
]

const CREE: ProduitDto = {
  id: 9,
  code: 'P00010',
  nom: 'Gants stériles T7,5',
  categorieId: 2,
  categorieNom: 'Dispositifs médicaux',
  formeDosage: null,
  uniteBase: 'paire',
  unitesParBoite: 50,
  seuilMin: 0,
  prixAchat: 0,
  prixUsage: 0,
  actif: true,
  codesFabricant: [{ id: 3, code: '04006381333931', type: 'GTIN' }],
}

describe('ProduitForm', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('« Proposer » remplit le code avec le code suivant', async () => {
    mockFetch({
      'GET /api/categories': () => json(200, CATEGORIES),
      'GET /api/produits/code-suivant': () => json(200, { code: 'P00008' }),
    })
    rendre(<ProduitForm onEnregistre={() => {}} />)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Proposer' }))

    expect(await screen.findByDisplayValue('P00008')).toBe(screen.getByLabelText(/^Code produit/))
  })

  it('refuse un nom vide sans rien envoyer', async () => {
    const fetchMock = mockFetch({ 'GET /api/categories': () => json(200, CATEGORIES) })
    rendre(<ProduitForm onEnregistre={() => {}} />)
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/^Code produit/), 'P00010')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(screen.getByLabelText(/^Nom/)).toHaveAccessibleDescription(fr.produits.obligatoire)
    expect(appels(fetchMock, 'POST', '/api/produits')).toHaveLength(0)
  })

  it('rattache le code-barres scanné au nouveau produit', async () => {
    const fetchMock = mockFetch({
      'GET /api/categories': () => json(200, CATEGORIES),
      'POST /api/produits': () => json(201, CREE),
    })
    const onEnregistre = vi.fn()
    rendre(<ProduitForm codeFabricantInitial="4006381333931" onEnregistre={onEnregistre} />)
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/^Code produit/), 'P00010')
    await user.type(screen.getByLabelText(/^Nom/), 'Gants stériles T7,5')
    await user.selectOptions(await screen.findByLabelText(/^Catégorie/), 'Dispositifs médicaux')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await vi.waitFor(() => expect(onEnregistre).toHaveBeenCalledWith(CREE))
    const [[, init]] = appels(fetchMock, 'POST', '/api/produits')
    const corps = JSON.parse(String((init as RequestInit).body))
    expect(corps.codesFabricant).toEqual(['4006381333931'])
    expect(corps).toMatchObject({ code: 'P00010', nom: 'Gants stériles T7,5', categorieId: 2 })
  })

  it('en modification, affiche les prix à la française et ne propose pas de nouveau code', async () => {
    mockFetch({ 'GET /api/categories': () => json(200, CATEGORIES) })
    rendre(<ProduitForm initial={{ ...CREE, prixAchat: 75.5, prixUsage: 95 }} onEnregistre={() => {}} />)

    expect(screen.getByLabelText(/^Prix d'achat/)).toHaveValue('75,50')
    expect(screen.getByLabelText(/^Prix d'usage/)).toHaveValue('95,00')
    expect(screen.queryByRole('button', { name: 'Proposer' })).not.toBeInTheDocument()
  })
})
