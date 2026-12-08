import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fr from '../../i18n/fr.json'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { ProduitDto } from './api'
import ProduitDetailPage from './ProduitDetailPage'

const CEFAZOLINE: ProduitDto = {
  id: 1,
  code: 'P00001',
  nom: 'Céfazoline',
  categorieId: 1,
  categorieNom: 'Médicaments',
  formeDosage: '1 g, poudre pour injection',
  uniteBase: 'flacon',
  unitesParBoite: 25,
  seuilMin: 100,
  prixAchat: 185,
  prixUsage: 230,
  actif: true,
  codesFabricant: [{ id: 3, code: '06130001000014', type: 'GTIN' }],
}

const ouvrir = (role: 'PHARMACIEN' | 'CONSULTATION') =>
  rendre(<ProduitDetailPage />, { role, route: '/produits/1', chemin: '/produits/:id' })

describe('ProduitDetailPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('envoie le code scanné et affiche le refus du serveur', async () => {
    const fetchMock = mockFetch({
      'GET /api/produits/1': () => json(200, CEFAZOLINE),
      'POST /api/produits/1/codes-fabricant': () => json(409, { code: 'CODE_FABRICANT_EXISTE', detail: 'existe' }),
    })
    ouvrir('PHARMACIEN')
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText(fr.produits.scanCodeFabricant), '6130001000021{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.erreurs.CODE_FABRICANT_EXISTE)
    const [[, init]] = appels(fetchMock, 'POST', '/api/produits/1/codes-fabricant')
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ code: '6130001000021' })
  })

  it('en consultation, la fiche est en lecture seule', async () => {
    mockFetch({ 'GET /api/produits/1': () => json(200, CEFAZOLINE) })
    ouvrir('CONSULTATION')

    expect(await screen.findByRole('heading', { name: 'Céfazoline' })).toBeInTheDocument()
    expect(screen.getByText('06130001000014')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retirer' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(fr.produits.scanCodeFabricant)).not.toBeInTheDocument()
  })
})
