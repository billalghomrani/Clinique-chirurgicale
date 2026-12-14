import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { LotEmplacementDto } from '../ma-pharmacie/api'
import SortieEditeur from './SortieEditeur'

const lot = (l: Partial<LotEmplacementDto>): LotEmplacementDto => ({
  produitId: 3,
  produitCode: 'P00003',
  produitNom: 'Seringue 5 ml',
  uniteBase: 'pièce',
  unitesParBoite: 100,
  lotId: 1,
  numeroLot: 'L1',
  datePeremption: '2030-06-30',
  quantite: 10,
  formeDosage: null,
  bloque: false,
  ...l,
})

const STOCK = [
  lot({ lotId: 2, numeroLot: 'LOIN', datePeremption: '2031-01-31', quantite: 10 }),
  lot({ lotId: 1, numeroLot: 'PROCHE', datePeremption: '2030-03-31', quantite: 2 }),
  lot({ lotId: 9, numeroLot: 'VIEUX', datePeremption: '2020-01-31', quantite: 5 }),
]
const SERINGUE = { id: 3, code: 'P00003', nom: 'Seringue 5 ml', uniteBase: 'pièce', unitesParBoite: 100 }
const code = (p: Record<string, unknown> = {}) => ({
  type: 'GS1', valeurBrute: 'x', cleProduit: null, produit: SERINGUE, numeroLot: null, datePeremption: null,
  numeroSerie: null, lotId: null, complet: true, ...p,
})

function serveur(decodage: unknown = code()) {
  return mockFetch({
    'GET /api/ma-pharmacie/stock': () => json(200, STOCK),
    'GET /api/sorties/services': () => json(200, [{ id: 4, nom: 'Chirurgie' }]),
    'GET /api/personnel': (_i, url) =>
      json(200, url.searchParams.get('categorie') === 'MEDECIN'
        ? [{ id: 8, nom: 'Benali', prenom: 'Karim', nomComplet: 'Karim Benali', categorie: 'MEDECIN', serviceId: null, serviceNom: null, numeroPraticien: null, actif: true }]
        : []),
    'GET /api/codes/decoder': () => json(200, decodage),
    'POST /api/sorties': (init) => json(201, { id: 12, numero: 'SOR-2026-00012', ...JSON.parse(String(init.body)), lignes: [], retours: [] }),
  })
}

const afficher = () => rendre(<SortieEditeur />, { role: 'SATELLITE', route: '/sorties/nouvelle' })

describe('SortieEditeur', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('chaque scan ajoute une unité, remise selon le premier périmé, premier sorti', async () => {
    const fetchMock = serveur()
    afficher()
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByLabelText(/Personne/), await screen.findByRole('option', { name: 'Karim Benali' }))
    await user.type(screen.getByLabelText(/Nom du patient/), 'Mme Kaci')
    const scan = screen.getByLabelText('Lecture de code-barres')
    await waitFor(() => expect(scan).toBeEnabled())
    for (let i = 0; i < 3; i++) await user.type(scan, 'x{Enter}')
    await waitFor(() => expect(screen.getByLabelText('Demandé, Seringue 5 ml')).toHaveValue('3'))
    const ligne = screen.getByLabelText('Demandé, Seringue 5 ml').closest('tr')!
    expect(within(ligne).getByText('PROCHE')).toBeInTheDocument()
    expect(within(ligne).getByText('5 périmées')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Valider la sortie' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/sorties')).toHaveLength(1))
    const corps = JSON.parse(String((appels(fetchMock, 'POST', '/api/sorties')[0][1] as RequestInit).body))
    expect(corps).toMatchObject({
      demandeurType: 'MEDECIN',
      personnelId: 8,
      patientNom: 'Mme Kaci',
      motif: null,
      lignes: [{ produitId: 3, quantiteDemandee: 3, lots: [{ lotId: 1, quantite: 2 }, { lotId: 2, quantite: 1 }] }],
    })
  })

  it('refuse un lot périmé au scan', async () => {
    serveur(code({ numeroLot: 'VIEUX', datePeremption: '2020-01-31' }))
    afficher()
    const user = userEvent.setup()
    const scan = await screen.findByLabelText('Lecture de code-barres')
    await waitFor(() => expect(scan).toBeEnabled())
    await user.type(scan, 'x{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ce lot est périmé : il ne peut pas être remis.')
    expect(screen.queryByLabelText('Demandé, Seringue 5 ml')).not.toBeInTheDocument()
  })

  it("exige la personne, et l'usage prévu sans patient", async () => {
    const fetchMock = serveur()
    afficher()
    const user = userEvent.setup()
    const scan = await screen.findByLabelText('Lecture de code-barres')
    await waitFor(() => expect(scan).toBeEnabled())
    await user.type(scan, 'x{Enter}')
    await screen.findByLabelText('Demandé, Seringue 5 ml')
    await user.click(screen.getByRole('button', { name: 'Valider la sortie' }))
    expect(screen.getByText('Choisissez la personne qui reçoit les produits.')).toBeInTheDocument()
    expect(screen.getByText("Sans patient, indiquez l'usage prévu.")).toBeInTheDocument()
    expect(appels(fetchMock, 'POST', '/api/sorties')).toHaveLength(0)
  })

  it('un patient se saisit sans liste du personnel', async () => {
    const fetchMock = serveur()
    afficher()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'Patient' }))
    expect(screen.queryByLabelText(/Personne/)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText(/Nom du patient/), 'M. Ouali')
    await user.type(screen.getByRole('searchbox', { name: /Ajouter un produit/ }), 'serin')
    await user.click(await screen.findByRole('button', { name: 'Ajouter Seringue 5 ml' }))
    await user.click(screen.getByRole('button', { name: 'Valider la sortie' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/sorties')).toHaveLength(1))
    const corps = JSON.parse(String((appels(fetchMock, 'POST', '/api/sorties')[0][1] as RequestInit).body))
    expect(corps).toMatchObject({ demandeurType: 'PATIENT', personnelId: null, patientNom: 'M. Ouali' })
    expect(corps.lignes[0].lots).toEqual([{ lotId: 1, quantite: 1 }])
  })
})
