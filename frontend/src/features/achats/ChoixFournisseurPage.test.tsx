import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { BonDto, SuggestionDto } from './api'
import ChoixFournisseurPage from './ChoixFournisseurPage'

const ligne = (id: number, produitId: number, nom: string) => ({
  id,
  produitId,
  produitCode: `P-00${produitId}`,
  produitNom: nom,
  formeDosage: null,
  uniteBase: 'pièce',
  unitesParBoite: 10,
  mode: 'BOITE' as const,
  quantite: 2,
  quantiteUnites: 20,
  recuUnites: 0,
  resteUnites: 20,
})

const BON: BonDto = {
  id: 9,
  numero: 'BC-046-2026',
  dateBon: '2026-12-08',
  dateEnvoi: null,
  statut: 'BROUILLON',
  fournisseurId: null,
  fournisseurNom: null,
  note: null,
  creePar: 'Pharmacienne responsable',
  lignes: [ligne(31, 1, 'Compresse stérile'), ligne(32, 2, 'Bétadine dermique')],
  receptions: [],
}

const SUGGESTION: SuggestionDto = {
  nombreLignes: 2,
  fournisseurs: [
    {
      fournisseurId: 4,
      nom: 'MediPlus',
      lignesCouvertes: 2,
      lignesSansPrix: 0,
      totalEstime: 1500,
      delaiJours: 3,
      sourceDelai: 'HISTORIQUE',
      derniereLivraison: '2026-11-30',
      moinsCher: true,
      plusRapide: true,
      partiel: false,
      lignes: [
        { ligneId: 31, produitId: 1, prixUnitaire: 500, source: 'RECEPTION', montant: 1000 },
        { ligneId: 32, produitId: 2, prixUnitaire: 500, source: 'TARIF', montant: 500 },
      ],
    },
    {
      fournisseurId: 5,
      nom: "Pharm'Est",
      lignesCouvertes: 1,
      lignesSansPrix: 1,
      totalEstime: 900,
      delaiJours: 7,
      sourceDelai: 'HABITUEL',
      derniereLivraison: null,
      moinsCher: false,
      plusRapide: false,
      partiel: true,
      lignes: [
        { ligneId: 31, produitId: 1, prixUnitaire: 450, source: 'TARIF', montant: 900 },
        { ligneId: 32, produitId: 2, prixUnitaire: null, source: 'INCONNU', montant: null },
      ],
    },
  ],
}

const fournisseur = (id: number, nom: string, actif = true) => ({
  id,
  nom,
  telephone: null,
  adresse: null,
  registreCommerce: null,
  notes: null,
  actif,
  delaiHabituelJours: null,
})

const pdf = () => new Response('%PDF-1.7', { status: 200, headers: { 'Content-Type': 'application/pdf' } })

const routes = {
  'GET /api/bons-demande/9': () => json(200, BON),
  'GET /api/bons-demande/9/suggestion': () => json(200, SUGGESTION),
  'GET /api/fournisseurs': () =>
    json(200, [fournisseur(4, 'MediPlus'), fournisseur(5, "Pharm'Est"), fournisseur(6, 'SoluMed'), fournisseur(7, 'Ancien', false)]),
  'PUT /api/bons-demande/9/fournisseur': (init: RequestInit) => {
    const { fournisseurId } = JSON.parse(String(init.body))
    return json(200, { ...BON, fournisseurId, fournisseurNom: fournisseurId === 4 ? 'MediPlus' : 'SoluMed' })
  },
  'GET /api/bons-demande/9/pdf': pdf,
  'POST /api/bons-demande/9/envoyer': () => json(200, { ...BON, statut: 'ENVOYE', fournisseurId: 4 }),
}

const afficher = () =>
  rendre(<ChoixFournisseurPage />, { route: '/achats/9/fournisseur', chemin: '/achats/:id/fournisseur' })

const rangee = async (nom: string) => (await screen.findByRole('button', { name: nom })).closest('tr') as HTMLElement

describe('ChoixFournisseurPage', () => {
  beforeEach(() => {
    vi.stubGlobal('open', vi.fn(() => ({ location: { href: '' }, close: vi.fn() })))
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('affiche les badges et signale une estimation partielle', async () => {
    mockFetch(routes)
    afficher()
    const a = await rangee('MediPlus')
    expect(within(a).getByText('Le moins cher')).toBeInTheDocument()
    expect(within(a).getByText('Le plus rapide')).toBeInTheDocument()
    expect(within(a).getByText('3 j')).toBeInTheDocument()
    expect(within(a).getByText('2 / 2')).toBeInTheDocument()
    const b = await rangee("Pharm'Est")
    expect(within(b).getByText(/estimation partielle/)).toBeInTheDocument()
    expect(within(b).getByText('7 j (habituel)')).toBeInTheDocument()
  })

  it('déplie le détail des prix par ligne', async () => {
    mockFetch(routes)
    afficher()
    const user = userEvent.setup()
    const bascule = within(await rangee('MediPlus')).getByRole('button', { name: /Détail des prix/ })
    expect(screen.queryByText('Compresse stérile')).not.toBeInTheDocument()
    await user.click(bascule)
    expect(bascule).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Compresse stérile')).toBeInTheDocument()
    await user.click(within(await rangee("Pharm'Est")).getByRole('button', { name: /Détail des prix/ }))
    expect(screen.getByText('Prix inconnu')).toBeInTheDocument()
  })

  it('choisit le fournisseur, montre l’aperçu, puis valide et imprime', async () => {
    const fetchMock = mockFetch(routes)
    afficher()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'MediPlus' }))

    await waitFor(() => expect(appels(fetchMock, 'PUT', '/api/bons-demande/9/fournisseur')).toHaveLength(1))
    const corps = JSON.parse(String((appels(fetchMock, 'PUT', '/api/bons-demande/9/fournisseur')[0][1] as RequestInit).body))
    expect(corps).toEqual({ fournisseurId: 4 })
    expect(await screen.findByTitle('Aperçu du bon de demande')).toBeInTheDocument()
    expect(screen.queryByText(/n'a pas de prix connu/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Valider et imprimer' }))
    await waitFor(() => expect(appels(fetchMock, 'GET', '/api/bons-demande/9/pdf')).toHaveLength(2))
    const chemins = fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? 'GET'} ${url}`)
    expect(chemins.indexOf('POST /api/bons-demande/9/envoyer')).toBeGreaterThan(-1)
    expect(chemins.indexOf('POST /api/bons-demande/9/envoyer')).toBeLessThan(chemins.lastIndexOf('GET /api/bons-demande/9/pdf'))
    expect(window.open).toHaveBeenCalled()
  })

  it('prévient sans bloquer quand le fournisseur choisi n’a pas de prix', async () => {
    mockFetch(routes)
    afficher()
    const user = userEvent.setup()
    const choix = await screen.findByLabelText('Choisir un autre fournisseur')
    await within(choix).findByRole('option', { name: 'SoluMed' })
    expect(within(choix).queryByRole('option', { name: 'Ancien' })).not.toBeInTheDocument()
    await user.selectOptions(choix, 'SoluMed')
    await user.click(screen.getByRole('button', { name: 'Choisir' }))

    expect(await screen.findByText(/n'a pas de prix connu pour 2 produits du bon/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Valider et imprimer' })).toBeEnabled()
  })

  it('ne prétend pas qu’un fournisseur n’a aucun prix quand la comparaison n’a pas pu être chargée', async () => {
    mockFetch({ ...routes, 'GET /api/bons-demande/9/suggestion': () => json(500, { code: 'ERREUR_INTERNE' }) })
    afficher()
    const user = userEvent.setup()
    const choix = await screen.findByLabelText('Choisir un autre fournisseur')
    await within(choix).findByRole('option', { name: 'SoluMed' })
    await user.selectOptions(choix, 'SoluMed')
    await user.click(screen.getByRole('button', { name: 'Choisir' }))

    expect(await screen.findByTitle('Aperçu du bon de demande')).toBeInTheDocument()
    expect(screen.queryByText(/n'a pas de prix connu/)).not.toBeInTheDocument()
  })

  it('renvoie vers le bon quand il n’est plus en brouillon', async () => {
    mockFetch({ ...routes, 'GET /api/bons-demande/9': () => json(200, { ...BON, statut: 'ENVOYE' }) })
    rendre(
      <Routes>
        <Route path="/achats/:id/fournisseur" element={<ChoixFournisseurPage />} />
        <Route path="/achats/:id" element={<p>Détail du bon</p>} />
      </Routes>,
      { route: '/achats/9/fournisseur' },
    )
    expect(await screen.findByText('Détail du bon')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'MediPlus' })).not.toBeInTheDocument()
  })
})
