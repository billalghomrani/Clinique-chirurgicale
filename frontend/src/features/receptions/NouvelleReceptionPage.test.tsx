import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import NouvelleReceptionPage from './NouvelleReceptionPage'

const COMPRESSE = { id: 1, code: 'P00001', nom: 'Compresse', uniteBase: 'pièce', unitesParBoite: 100, prixAchat: 12 }
const MEDIPLUS = { id: 4, nom: 'MediPlus', telephone: null, adresse: null, registreCommerce: null, notes: null, actif: true }
const PHARMEST = { ...MEDIPLUS, id: 5, nom: "Pharm'Est" }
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

  describe('rattachée à un bon de demande', () => {
    const ligneBon = (id: number, produitId: number, nom: string) => ({
      id,
      produitId,
      produitCode: `P0000${produitId}`,
      produitNom: nom,
      formeDosage: null,
      uniteBase: 'pièce',
      unitesParBoite: 100,
      mode: 'BOITE',
      quantite: 3,
      quantiteUnites: 300,
      recuUnites: 0,
      resteUnites: 300,
    })
    const bon = (lignes: ReturnType<typeof ligneBon>[]) => ({
      id: 9,
      numero: 'BC-046-2026',
      dateBon: '2026-12-08',
      dateEnvoi: '2026-12-08',
      statut: 'ENVOYE',
      fournisseurId: 4,
      fournisseurNom: 'MediPlus',
      note: null,
      creePar: 'Pharmacienne',
      lignes,
      receptions: [],
    })
    const serveur = (lignes = [ligneBon(31, 1, 'Compresse')]) =>
      mockFetch({
        'GET /api/fournisseurs': () => json(200, [MEDIPLUS, PHARMEST]),
        'GET /api/codes/decoder': () => json(200, GS1),
        'GET /api/bons-demande': (_init, url) =>
          json(200, {
            content:
              url.searchParams.get('fournisseurId') === '4'
                ? [{ id: 9, numero: 'BC-046-2026', dateBon: '2026-12-08', dateEnvoi: '2026-12-08', statut: 'ENVOYE', fournisseurNom: 'MediPlus', nombreLignes: lignes.length }]
                : [],
            total: 1,
            page: 0,
            size: 50,
          }),
        'GET /api/bons-demande/9': () => json(200, bon(lignes)),
        'POST /api/receptions': () => json(201, { ...RECEPTION, bonDemandeId: 9, bonDemandeNumero: 'BC-046-2026' }),
      })

    async function choisirBon(user: ReturnType<typeof userEvent.setup>) {
      await screen.findByRole('option', { name: 'MediPlus' })
      await user.selectOptions(screen.getByLabelText(/^Fournisseur/), 'MediPlus')
      const champBon = screen.getByLabelText('Bon de demande')
      await within(champBon).findByRole('option', { name: 'BC-046-2026 — 08/12/2026' })
      await user.selectOptions(champBon, 'BC-046-2026 — 08/12/2026')
      return champBon
    }

    it('lie la réception au bon et suit le reçu maintenant', async () => {
      const fetchMock = serveur()
      rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })
      const user = userEvent.setup()
      expect(screen.getByLabelText('Bon de demande')).toBeDisabled()

      await choisirBon(user)
      const [[url]] = appels(fetchMock, 'GET', '/api/bons-demande')
      expect(String(url)).toContain('fournisseurId=4')
      expect(String(url)).toContain('statut=ENVOYE&statut=RECU_PARTIEL')
      const panneau = await screen.findByRole('region', { name: /BC-046-2026/ })
      expect(within(panneau).getByRole('columnheader', { name: 'Commandé' })).toBeInTheDocument()

      await user.type(screen.getByLabelText('Lecture de code-barres'), '0104006381333931{Enter}')
      const ligne = await within(panneau).findByRole('row', { name: /Compresse/ })
      // Cellules après l'en-tête de ligne (produit) : commandé, déjà reçu, reçu maintenant, reste.
      await waitFor(() => expect(within(ligne).getAllByRole('cell')[2]).toHaveTextContent('1 boîte'))
      expect(within(ligne).getAllByRole('cell')[3]).toHaveTextContent('2 boîtes')
      await user.click(screen.getByRole('button', { name: 'Valider la réception' }))

      expect(await screen.findByRole('dialog', { name: 'Imprimer les étiquettes' })).toBeInTheDocument()
      const [[, init]] = appels(fetchMock, 'POST', '/api/receptions')
      expect(JSON.parse(String((init as RequestInit).body)).bonDemandeId).toBe(9)
    })

    it('retire le bon quand le fournisseur change', async () => {
      serveur()
      rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })
      const user = userEvent.setup()
      const champBon = await choisirBon(user)
      expect(await screen.findByRole('region', { name: /BC-046-2026/ })).toBeInTheDocument()

      await user.selectOptions(screen.getByLabelText(/^Fournisseur/), "Pharm'Est")
      expect(champBon).toHaveValue('')
      expect(screen.queryByRole('region', { name: /BC-046-2026/ })).not.toBeInTheDocument()
    })

    it('signale un produit reçu hors bon', async () => {
      serveur([ligneBon(32, 2, 'Bétadine')])
      rendre(<NouvelleReceptionPage />, { role: 'PREPARATEUR' })
      const user = userEvent.setup()
      await choisirBon(user)
      await screen.findByRole('region', { name: /BC-046-2026/ })

      await user.type(screen.getByLabelText('Lecture de code-barres'), '0104006381333931{Enter}')
      const lot = await screen.findByLabelText('N° de lot, Compresse')
      expect(within(lot.closest('tr') as HTMLElement).getByText('Hors bon')).toBeInTheDocument()
    })
  })
})
