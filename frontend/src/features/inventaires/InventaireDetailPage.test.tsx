import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { InventaireDto, LigneInventaireDto } from './api'
import InventaireDetailPage from './InventaireDetailPage'

const ligne = (x: Partial<LigneInventaireDto>): LigneInventaireDto => ({
  id: 1,
  produitId: 3,
  produitCode: 'P00003',
  produitNom: 'Seringue 5 ml',
  formeDosage: null,
  uniteBase: 'pièce',
  unitesParBoite: 10,
  lotId: 2,
  lotNumero: 'LOIN',
  datePeremption: '2031-01-31',
  perime: false,
  bloque: false,
  quantiteTheorique: 100,
  quantiteComptee: null,
  ecart: null,
  valeurEcart: null,
  motifEcart: null,
  comptePar: null,
  compteLe: null,
  stockActuel: 100,
  quantiteAvant: null,
  quantiteApres: null,
  ...x,
})

const INVENTAIRE: InventaireDto = {
  id: 9,
  numero: 'INV-2026-00009',
  emplacementId: 5,
  emplacement: 'Chirurgie – Bloc 1',
  emplacementType: 'SATELLITE',
  statut: 'EN_COURS',
  categorieId: null,
  categorie: null,
  aveugle: false,
  quantitesMasquees: false,
  note: null,
  creePar: 'bloc1',
  creeLe: '2026-12-08T09:00:00+01:00',
  soumisPar: null,
  soumisLe: null,
  validePar: null,
  valideLe: null,
  annulePar: null,
  annuleLe: null,
  motifAnnulation: null,
  motifRenvoi: null,
  resume: { lignes: 2, comptees: 0, ecarts: 0, manquants: 0, excedents: 0, valeurManquants: 0, valeurExcedents: 0 },
  lignes: [ligne({}), ligne({ id: 2, lotId: 4, produitId: 6, produitCode: 'P00006', produitNom: 'Compresse', lotNumero: 'C1', quantiteTheorique: 30, stockActuel: 30 })],
}

const afficher = (role: 'SATELLITE' | 'PHARMACIEN') =>
  rendre(<InventaireDetailPage />, { role, route: '/inventaires/9', chemin: '/inventaires/:id' })

const corps = (fetchMock: ReturnType<typeof mockFetch>, method: string, path: string, i = 0) =>
  JSON.parse(String((appels(fetchMock, method, path)[i][1] as RequestInit).body))

describe('InventaireDetailPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('le compteur scanne une boîte puis saisit une quantité ; un écart demande une raison', async () => {
    let courant = INVENTAIRE
    const fetchMock = mockFetch({
      'GET /api/inventaires/9': () => json(200, courant),
      'GET /api/codes/decoder': () =>
        json(200, {
          type: 'GS1',
          valeurBrute: 'x',
          cleProduit: '0',
          produit: { id: 3, code: 'P00003', nom: 'Seringue 5 ml', uniteBase: 'pièce', unitesParBoite: 10, prixAchat: 5 },
          numeroLot: 'LOIN',
          datePeremption: '2031-01-31',
          numeroSerie: null,
          lotId: 2,
          complet: true,
        }),
      'POST /api/inventaires/9/comptages': () => json(200, ligne({ quantiteComptee: 10, ecart: -90 })),
      'PUT /api/inventaires/9/lignes/2': () => {
        const maj = ligne({ id: 2, lotId: 4, produitNom: 'Compresse', lotNumero: 'C1', quantiteTheorique: 30, stockActuel: 30, quantiteComptee: 28, ecart: -2, valeurEcart: -6 })
        courant = { ...courant, lignes: [courant.lignes[0], maj] }
        return json(200, maj)
      },
    })
    afficher('SATELLITE')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: '1 boîte' }))
    const scan = screen.getByLabelText('Lecture de code-barres')
    await waitFor(() => expect(scan).toBeEnabled())
    await user.type(scan, 'x{Enter}')
    expect(await screen.findByText(/\+10 Seringue 5 ml \(lot LOIN\)/)).toBeInTheDocument()
    expect(corps(fetchMock, 'POST', '/api/inventaires/9/comptages')).toEqual({ lotId: 2, quantite: 10 })

    const quantite = screen.getByLabelText('Quantité comptée de Compresse C1')
    await user.type(quantite, '28{Enter}')
    await waitFor(() => expect(appels(fetchMock, 'PUT', '/api/inventaires/9/lignes/2')).toHaveLength(1))
    expect(corps(fetchMock, 'PUT', '/api/inventaires/9/lignes/2')).toEqual({ quantiteComptee: 28, motifEcart: null })
    expect(await screen.findByText('Indiquez la raison de cet écart.')).toBeInTheDocument()
    // Le satellite ne peut pas valider : il soumet.
    expect(screen.queryByRole('button', { name: 'Valider et régulariser' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Soumettre' })).toBeInTheDocument()
  })

  it('refuse une quantité invalide sans appeler le serveur', async () => {
    const fetchMock = mockFetch({ 'GET /api/inventaires/9': () => json(200, INVENTAIRE) })
    afficher('SATELLITE')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Quantité comptée de Seringue 5 ml LOIN'), '-3{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Saisissez un nombre entier positif.')
    expect(appels(fetchMock, 'PUT', '/api/inventaires/9/lignes/1')).toHaveLength(0)
  })

  it("en comptage à l'aveugle, les quantités attendues sont cachées", async () => {
    mockFetch({
      'GET /api/inventaires/9': () =>
        json(200, {
          ...INVENTAIRE,
          aveugle: true,
          quantitesMasquees: true,
          resume: { lignes: 2, comptees: 0, ecarts: null, manquants: null, excedents: null, valeurManquants: null, valeurExcedents: null },
          lignes: INVENTAIRE.lignes.map((l) => ({ ...l, quantiteTheorique: null, stockActuel: null })),
        }),
    })
    afficher('SATELLITE')
    expect(await screen.findByLabelText('Quantité comptée de Seringue 5 ml LOIN')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Attendu' })).not.toBeInTheDocument()
    expect(screen.queryByText('100')).not.toBeInTheDocument()
    expect(screen.getAllByText(/Comptage à l'aveugle/).length).toBeGreaterThan(0)
  })

  it('le pharmacien valide un inventaire soumis après confirmation', async () => {
    const soumis: InventaireDto = {
      ...INVENTAIRE,
      statut: 'SOUMIS',
      soumisPar: 'bloc1',
      soumisLe: '2026-12-08T09:50:00+01:00',
      resume: { lignes: 2, comptees: 2, ecarts: 1, manquants: 1, excedents: 0, valeurManquants: 20, valeurExcedents: 0 },
      lignes: [
        ligne({ quantiteComptee: 96, ecart: -4, valeurEcart: -20, motifEcart: 'Casse' }),
        ligne({ id: 2, lotId: 4, produitNom: 'Compresse', lotNumero: 'C1', quantiteTheorique: 30, quantiteComptee: 30, ecart: 0, stockActuel: 30 }),
      ],
    }
    const fetchMock = mockFetch({
      'GET /api/inventaires/9': () => json(200, soumis),
      'POST /api/inventaires/9/validation': () => json(200, { ...soumis, statut: 'VALIDE', valideLe: '2026-12-08T10:00:00+01:00', validePar: 'pharma' }),
    })
    afficher('PHARMACIEN')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Valider et régulariser' }))
    const dialogue = screen.getByRole('dialog')
    expect(within(dialogue).getByText('1 écart sera régularisé.')).toBeInTheDocument()
    expect(within(dialogue).getByText(/1 lot manquant, valeur/)).toBeInTheDocument()
    await user.click(within(dialogue).getByRole('button', { name: 'Valider' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/inventaires/9/validation')).toHaveLength(1))
  })

  it('le pharmacien renvoie au comptage avec un motif', async () => {
    const soumis: InventaireDto = { ...INVENTAIRE, statut: 'SOUMIS', resume: { ...INVENTAIRE.resume, comptees: 2 }, lignes: INVENTAIRE.lignes.map((l) => ({ ...l, quantiteComptee: 1, ecart: -99 })) }
    const fetchMock = mockFetch({
      'GET /api/inventaires/9': () => json(200, soumis),
      'POST /api/inventaires/9/renvoi': () => json(200, { ...soumis, statut: 'EN_COURS', motifRenvoi: 'Recompter les seringues' }),
    })
    afficher('PHARMACIEN')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Renvoyer au comptage' }))
    const dialogue = screen.getByRole('dialog')
    await user.type(within(dialogue).getByRole('textbox'), 'Recompter les seringues')
    await user.click(within(dialogue).getByRole('button', { name: 'Renvoyer' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/inventaires/9/renvoi')).toHaveLength(1))
    expect(corps(fetchMock, 'POST', '/api/inventaires/9/renvoi')).toEqual({ motif: 'Recompter les seringues' })
  })
})
