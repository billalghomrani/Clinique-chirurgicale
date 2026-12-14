import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { Bloc, TableauDto } from './api'
import { maximumRond } from './echelles'
import TableauDeBordPage from './TableauDeBordPage'

const TOUS: Bloc[] = [
  'INDICATEURS',
  'ALERTES',
  'VALEUR_PHARMACIES',
  'EVOLUTION',
  'CONSOMMATION_PHARMACIES',
  'TOP_PRODUITS',
  'RUPTURES',
  'PEREMPTIONS',
  'NON_SERVIS',
  'DEMANDES',
]

const donnees = (x: Partial<TableauDto> = {}): TableauDto => ({
  du: '2026-11-09',
  au: '2026-12-08',
  emplacementId: null,
  granularite: 'JOUR',
  indicateurs: {
    valeurStock: 1_250_000,
    valeurCentrale: 1_000_000,
    valeurSatellites: 200_000,
    valeurTransit: 50_000,
    valeurQuarantaine: 0,
    valeurPerimee: 3_000,
    valeurBloquee: 0,
    produitsEnStock: 140,
    ruptures: 2,
    stocksFaibles: 5,
    lotsPeremptionProche: 4,
    valeurPeremptionProche: 12_000,
    lotsPerimes: 1,
    demandesEnAttente: 3,
    demandesAPreparer: 1,
    transfertsEnCours: 2,
    sorties: 30,
    quantiteSortie: 820,
    valeurSortie: 90_000,
    valeurSortiePrecedente: 60_000,
    valeurReceptions: 300_000,
    valeurEnvois: 120_000,
    quantiteDemandee: 400,
    quantiteAccordee: 360,
    tauxService: 0.9,
  },
  alertes: { RUPTURE: 2, STOCK_FAIBLE: 5, PERIME: 1, PEREMPTION_PROCHE: 4, NOUVELLE_DEMANDE: 3 },
  valeurParPharmacie: [
    { emplacementId: 1, nom: 'Pharmacie centrale', type: 'CENTRAL', disponible: 1_000_000, perimee: 3_000, bloquee: 0, lots: 300, ruptures: 1, faibles: 2 },
    { emplacementId: 5, nom: 'Chirurgie – Bloc 1', type: 'SATELLITE', disponible: 200_000, perimee: 0, bloquee: 0, lots: 40, ruptures: 1, faibles: 3 },
  ],
  consommationParPharmacie: [{ emplacementId: 5, nom: 'Chirurgie – Bloc 1', sorties: 30, quantite: 820, valeur: 90_000 }],
  topProduits: [{ produitId: 7, code: 'P-007', nom: 'Compresse stérile', uniteBase: 'unité', quantite: 500, valeur: 25_000 }],
  evolution: [
    { date: '2026-12-06', sorties: 1000, receptions: 0, envois: 500 },
    { date: '2026-12-07', sorties: 3000, receptions: 20_000, envois: 0 },
    { date: '2026-12-08', sorties: 2000, receptions: 0, envois: 1500 },
  ],
  ruptures: [
    {
      produitId: 8,
      produitCode: 'P-008',
      produitNom: 'Sérum physiologique',
      uniteBase: 'flacon',
      emplacementId: 5,
      emplacement: 'Chirurgie – Bloc 1',
      emplacementType: 'SATELLITE',
      disponible: 0,
      seuilMin: 20,
      seuilMax: 60,
      consommation30j: 45,
      quantiteSuggeree: 60,
    },
  ],
  peremptions: [],
  nonServis: [],
  demandes: [{ id: 3, numero: 'DEM-2026-00003', emplacementId: 5, emplacement: 'Chirurgie – Bloc 1', statut: 'ENVOYEE', urgent: true, date: '2026-12-08T08:00:00+01:00', lignes: 4 }],
  ...x,
})

describe('TableauDeBordPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('affiche les chiffres clés, les alertes et les blocs de la centrale', async () => {
    const fetchMock = mockFetch({
      'GET /api/tableau-de-bord': () => json(200, donnees()),
      'GET /api/tableau-de-bord/disposition': () => json(200, { blocs: TOUS, disponibles: TOUS, parDefaut: true }),
      'GET /api/emplacements': () => json(200, [{ id: 5, type: 'SATELLITE', nom: 'Chirurgie – Bloc 1', actif: true }]),
    })
    rendre(<TableauDeBordPage />, { route: '/tableau-de-bord' })

    expect(await screen.findByRole('heading', { name: 'Chiffres clés' })).toBeInTheDocument()
    const consommation = (await screen.findByText('Consommation de la période')).closest('li')!
    expect(within(consommation).getByText('+50 % par rapport à la période précédente')).toBeInTheDocument()
    expect(screen.getByText('Taux de service').closest('li')).toHaveTextContent('90 %')
    const ruptures = screen.getByRole('heading', { name: 'Alertes' }).closest('section')!
    expect(within(ruptures).getByRole('link', { name: /2\s*Rupture/ })).toHaveAttribute('href', '/alertes?type=RUPTURE')
    expect(screen.getByRole('table', { name: 'À réapprovisionner' })).toHaveTextContent('60 flacon')
    expect(screen.getByRole('link', { name: 'DEM-2026-00003' })).toHaveAttribute('href', '/demandes-pharmacies/3')
    expect(screen.getByText('Répartition de la valeur du stock')).toBeInTheDocument()

    // Période de 7 jours, puis une seule pharmacie.
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '7 jours' }))
    await user.selectOptions(screen.getByLabelText('Pharmacie'), '5')
    await waitFor(() => {
      const urls = appels(fetchMock, 'GET', '/api/tableau-de-bord').map(([u]) => new URL(String(u), 'http://localhost'))
      expect(urls.some((u) => u.searchParams.get('emplacementId') === '5')).toBe(true)
    })
    const urls = appels(fetchMock, 'GET', '/api/tableau-de-bord').map(([u]) => new URL(String(u), 'http://localhost'))
    const derniere = urls[urls.length - 1]
    const jours = (Date.parse(derniere.searchParams.get('au')!) - Date.parse(derniere.searchParams.get('du')!)) / 86_400_000
    expect(jours).toBe(6)
  })

  it('retire, remonte et ajoute des blocs, puis enregistre la disposition', async () => {
    let enregistre: unknown = null
    const fetchMock = mockFetch({
      'GET /api/tableau-de-bord': () => json(200, donnees()),
      'GET /api/tableau-de-bord/disposition': () =>
        json(200, { blocs: ['INDICATEURS', 'ALERTES', 'RUPTURES'], disponibles: TOUS, parDefaut: false }),
      'PUT /api/tableau-de-bord/disposition': (init) => {
        enregistre = JSON.parse(String(init.body))
        return json(200, { blocs: (enregistre as { blocs: Bloc[] }).blocs, disponibles: TOUS, parDefaut: false })
      },
      'GET /api/emplacements': () => json(200, []),
    })
    rendre(<TableauDeBordPage />, { route: '/tableau-de-bord' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Personnaliser' }))

    await user.click(screen.getByRole('button', { name: 'Retirer le bloc Alertes' }))
    expect(screen.queryByRole('heading', { name: 'Alertes' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Monter le bloc À réapprovisionner' }))
    await user.click(screen.getByRole('button', { name: 'Ajouter « Évolution des flux »' }))
    expect(screen.getByRole('heading', { name: 'Évolution des flux' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Enregistrer la disposition' }))
    await waitFor(() => expect(appels(fetchMock, 'PUT', '/api/tableau-de-bord/disposition')).toHaveLength(1))
    expect(enregistre).toEqual({ blocs: ['RUPTURES', 'INDICATEURS', 'EVOLUTION'] })
    expect(await screen.findByRole('button', { name: 'Personnaliser' })).toBeInTheDocument()
    const titres = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titres).toEqual(['À réapprovisionner', 'Chiffres clés', 'Évolution des flux'])
  })

  it('la pharmacie satellite voit son tableau sans filtre de pharmacie', async () => {
    const fetchMock = mockFetch({
      'GET /api/tableau-de-bord': () => json(200, donnees({ emplacementId: 5, valeurParPharmacie: [] })),
      'GET /api/tableau-de-bord/disposition': () =>
        json(200, { blocs: ['INDICATEURS', 'EVOLUTION', 'DEMANDES'], disponibles: ['INDICATEURS', 'EVOLUTION', 'DEMANDES'], parDefaut: true }),
    })
    rendre(<TableauDeBordPage />, { role: 'SATELLITE', route: '/tableau-de-bord' })
    expect(await screen.findByText('Mes demandes en cours')).toBeInTheDocument()
    expect(screen.getByText('Vue d’ensemble de Chirurgie – Bloc 1.', { exact: false })).toBeInTheDocument()
    expect(screen.queryByLabelText('Pharmacie')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'DEM-2026-00003' })).toHaveAttribute('href', '/demandes/3')
    // Deux séries pour une pharmacie : ses sorties et ce qu'elle reçoit de la centrale.
    expect(screen.getByText('Reçu de la centrale')).toBeInTheDocument()
    expect(screen.queryByText('Réceptions fournisseurs')).not.toBeInTheDocument()
    expect(appels(fetchMock, 'GET', '/api/emplacements')).toHaveLength(0)
  })

  it('les courbes se lisent au clavier et en tableau', async () => {
    mockFetch({
      'GET /api/tableau-de-bord': () => json(200, donnees()),
      'GET /api/tableau-de-bord/disposition': () => json(200, { blocs: ['EVOLUTION'], disponibles: TOUS, parDefaut: false }),
      'GET /api/emplacements': () => json(200, []),
    })
    rendre(<TableauDeBordPage />, { route: '/tableau-de-bord' })
    const user = userEvent.setup()
    const zone = await screen.findByRole('img', { name: /Évolution des flux/ })
    zone.focus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(screen.getByRole('status')).toHaveTextContent('07/12/2026')
    await user.click(screen.getByRole('button', { name: 'Afficher les valeurs' }))
    expect(screen.getAllByRole('row')).toHaveLength(4)
  })

  it('arrondit le haut de l’axe', () => {
    expect(maximumRond(0)).toBe(1)
    expect(maximumRond(3000)).toBe(5000)
    expect(maximumRond(20_000)).toBe(20_000)
    expect(maximumRond(21_000)).toBe(25_000)
  })
})
