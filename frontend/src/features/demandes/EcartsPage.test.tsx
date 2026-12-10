import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '../../auth/AuthContext'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import EcartsPage from './EcartsPage'

const ECART = {
  ligneEnvoiId: 31,
  demandeId: 7,
  demandeNumero: 'DEM-2026-00007',
  emplacementNom: 'Chirurgie – Bloc 1',
  produitNom: 'Seringue 5 ml',
  uniteBase: 'pièce',
  unitesParBoite: 100,
  numeroLot: 'SR2201',
  datePeremption: '2028-03-31',
  quantiteEnvoyee: 250,
  quantiteRecue: 240,
  ecart: 10,
  motif: 'ENDOMMAGE',
  motifTexte: null,
  recueLe: '2026-12-08T15:00:00+01:00',
}
const EN_TRANSIT = {
  demandeId: 9,
  numero: 'DEM-2026-00009',
  emplacementNom: 'Maternité – Salle 2',
  expedieeLe: '2026-12-05T10:00:00+01:00',
  joursDepuisEnvoi: 3,
  nombreLignes: 2,
}

function serveur() {
  return mockFetch({
    'GET /api/ecarts': () => json(200, [ECART]),
    'GET /api/envois-en-transit': () => json(200, [EN_TRANSIT]),
    'POST /api/ecarts/31/traiter': () => json(200, { demandeId: 7, statut: 'CLOTUREE' }),
  })
}

const afficher = (role: Role = 'PHARMACIEN') => rendre(<EcartsPage />, { role, route: '/ecarts' })
const corps = (fetchMock: ReturnType<typeof serveur>) =>
  JSON.parse(String((appels(fetchMock, 'POST', '/api/ecarts/31/traiter')[0][1] as RequestInit).body))

describe('EcartsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("remet l'écart dans le stock central après confirmation", async () => {
    const fetchMock = serveur()
    afficher()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Retour au stock central/ }))
    const fenetre = screen.getByRole('dialog')
    expect(within(fenetre).getByText('Les 10 pièces reviennent dans le stock central.')).toBeInTheDocument()
    await user.click(within(fenetre).getByRole('button', { name: 'Remettre au stock central' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/ecarts/31/traiter')).toHaveLength(1))
    expect(corps(fetchMock)).toEqual({ traitement: 'RETOUR_CENTRAL', motif: null })
  })

  it('exige le motif de la perte', async () => {
    const fetchMock = serveur()
    afficher()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Déclarer une perte/ }))
    const fenetre = screen.getByRole('dialog')
    const declarer = within(fenetre).getByRole('button', { name: 'Déclarer la perte' })
    expect(declarer).toBeDisabled()
    await user.type(within(fenetre).getByLabelText(/Motif de la perte/), 'Ampoules cassées')
    expect(declarer).toBeEnabled()
    await user.click(declarer)
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/ecarts/31/traiter')).toHaveLength(1))
    expect(corps(fetchMock)).toEqual({ traitement: 'PERTE', motif: 'Ampoules cassées' })
  })

  it('montre les écarts sans les boutons à qui ne peut pas les traiter', async () => {
    serveur()
    afficher('CONSULTATION')
    expect(await screen.findByText('Seringue 5 ml')).toBeInTheDocument()
    expect(screen.getByText('Endommagé')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retour au stock central/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Déclarer une perte/ })).not.toBeInTheDocument()
  })

  it('liste les envois non réceptionnés avec leur ancienneté', async () => {
    serveur()
    afficher()
    const section = await screen.findByRole('region', { name: 'Envois non réceptionnés' })
    expect(await within(section).findByText('3 jours')).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'DEM-2026-00009' })).toHaveAttribute('href', '/demandes-pharmacies/9')
  })
})
