import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import NouvelleReceptionPage from './NouvelleReceptionPage'

const COMPRESSE = { id: 1, code: 'P00001', nom: 'Compresse', uniteBase: 'pièce', unitesParBoite: 100, prixAchat: 12 }
const MEDIPLUS = { id: 4, nom: 'MediPlus', telephone: null, adresse: null, registreCommerce: null, notes: null, actif: true }
const GS1 = {
  type: 'GS1',
  valeurBrute: '0104006381333931172712311 0ABC123',
  cleProduit: '04006381333931',
  produit: COMPRESSE,
  numeroLot: 'ABC123',
  datePeremption: '2027-12-31',
  numeroSerie: null,
  lotId: null,
  complet: true,
}
const RECEPTION = {
  id: 7,
  numero: 'REC-2026-00007',
  dateReception: '2026-12-08',
  fournisseurId: 4,
  fournisseurNom: 'MediPlus',
  numeroBl: null,
  utilisateur: 'Test',
  lignes: [
    {
      id: 1,
      produitId: 1,
      produitCode: 'P00001',
      produitNom: 'Compresse',
      lotId: 12,
      numeroLot: 'ABC123',
      datePeremption: '2027-12-31',
      quantiteUnites: 100,
      nombreBoites: 1,
      prixAchatUnitaire: 12,
      codeSource: 'GS1_AVEC_LOT',
      etiquettesRequises: false,
    },
  ],
}

describe('NouvelleReceptionPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('enregistre la ligne scannée puis propose les étiquettes', async () => {
    const fetchMock = mockFetch({
      'GET /api/fournisseurs': () => json(200, [MEDIPLUS]),
      'GET /api/codes/decoder': () => json(200, GS1),
      'POST /api/receptions': () => json(201, RECEPTION),
    })
    rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Lecture de code-barres'), '0104006381333931{Enter}')
    expect(await screen.findByText('Compresse')).toBeInTheDocument()
    await user.selectOptions(await screen.findByLabelText(/^Fournisseur/), 'MediPlus')
    await user.click(screen.getByRole('button', { name: 'Valider la réception' }))

    expect(await screen.findByRole('dialog', { name: 'Imprimer les étiquettes' })).toBeInTheDocument()
    const [[, init]] = appels(fetchMock, 'POST', '/api/receptions')
    const corps = JSON.parse(String((init as RequestInit).body))
    expect(corps.fournisseurId).toBe(4)
    expect(corps.lignes[0]).toEqual({
      produitId: 1,
      numeroLot: 'ABC123',
      datePeremption: '2027-12-31',
      mode: 'BOITE',
      quantite: 1,
      prixUnitaire: 1200,
      codeSource: 'GS1_AVEC_LOT',
    })
  })
  describe('réception en cours', () => {
    const serveur = () =>
      mockFetch({
        'GET /api/fournisseurs': () => json(200, [MEDIPLUS]),
        'GET /api/codes/decoder': () => json(200, GS1),
        'POST /api/receptions': () => json(201, RECEPTION),
      })

    async function commencer(id = 1) {
      const rendu = rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR', id })
      const user = userEvent.setup()
      await user.type(screen.getByLabelText('Lecture de code-barres'), '0104006381333931{Enter}')
      expect(await screen.findByText('Compresse')).toBeInTheDocument()
      await user.selectOptions(await screen.findByLabelText(/^Fournisseur/), 'MediPlus')
      return { rendu, user }
    }

    it('est reprise au retour sur la page', async () => {
      serveur()
      const { rendu } = await commencer()
      rendu.unmount()

      rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })

      expect(await screen.findByText('Compresse')).toBeInTheDocument()
      expect(screen.getByLabelText('N° de lot, Compresse')).toHaveValue('ABC123')
      expect(screen.getByText(/Réception non terminée reprise/)).toBeInTheDocument()
      await screen.findByRole('option', { name: 'MediPlus' })
      expect(screen.getByLabelText(/^Fournisseur/)).toHaveValue('4')
    })

    it("n'apparaît pas pour un autre utilisateur", async () => {
      serveur()
      const { rendu } = await commencer(1)
      rendu.unmount()

      rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR', id: 2 })

      expect(await screen.findByText('Aucune boîte scannée')).toBeInTheDocument()
      expect(screen.queryByText('Compresse')).not.toBeInTheDocument()
    })

    it("Recommencer à zéro l'efface, après confirmation", async () => {
      serveur()
      const { rendu } = await commencer()
      rendu.unmount()
      const deuxieme = rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })
      const user = userEvent.setup()

      await user.click(await screen.findByRole('button', { name: 'Recommencer à zéro' }))
      const confirmation = screen.getByRole('dialog', { name: 'Recommencer la réception ?' })
      await user.click(within(confirmation).getByRole('button', { name: 'Effacer et recommencer' }))

      expect(await screen.findByText('Aucune boîte scannée')).toBeInTheDocument()
      expect(screen.getByLabelText(/^Fournisseur/)).toHaveValue('')
      await waitFor(() => expect(screen.getByLabelText('Lecture de code-barres')).toHaveFocus())
      deuxieme.unmount()
      rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })
      expect(await screen.findByText('Aucune boîte scannée')).toBeInTheDocument()
    })

    it('ne revient pas une fois validée', async () => {
      serveur()
      const { rendu, user } = await commencer()
      await user.click(screen.getByRole('button', { name: 'Valider la réception' }))
      expect(await screen.findByRole('dialog', { name: 'Imprimer les étiquettes' })).toBeInTheDocument()
      rendu.unmount()

      rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })

      expect(await screen.findByText('Aucune boîte scannée')).toBeInTheDocument()
      expect(screen.queryByText(/Réception non terminée reprise/)).not.toBeInTheDocument()
    })
  })
})
