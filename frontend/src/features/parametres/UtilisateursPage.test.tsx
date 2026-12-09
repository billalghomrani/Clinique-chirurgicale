import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import UtilisateursPage from './UtilisateursPage'

const EMPLACEMENTS = [
  { id: 1, type: 'CENTRAL', nom: 'Pharmacie centrale', actif: true },
  { id: 2, type: 'TRANSIT', nom: 'En transit', actif: true },
  { id: 5, type: 'SATELLITE', nom: 'Chirurgie – Bloc 1', actif: true },
  { id: 6, type: 'SATELLITE', nom: 'Chirurgie – Bloc 2', actif: false },
]

function serveur() {
  return mockFetch({
    'GET /api/utilisateurs': () =>
      json(200, [
        { id: 1, username: 'admin', nomComplet: 'Admin', role: 'ADMIN', actif: true, emplacementId: null, emplacementNom: null },
        {
          id: 2,
          username: 'bloc2',
          nomComplet: 'Bloc 2',
          role: 'SATELLITE',
          actif: true,
          emplacementId: 6,
          emplacementNom: 'Chirurgie – Bloc 2',
        },
      ]),
    'GET /api/emplacements': () => json(200, EMPLACEMENTS),
    'POST /api/utilisateurs': (init) => json(201, { id: 9, ...JSON.parse(String(init.body)), actif: true }),
  })
}

async function remplir(user: ReturnType<typeof userEvent.setup>, fenetre: HTMLElement) {
  await user.type(within(fenetre).getByLabelText(/Nom d'utilisateur/), 'bloc1')
  await user.type(within(fenetre).getByLabelText(/Nom complet/), 'Bloc opératoire 1')
  await user.type(within(fenetre).getByLabelText(/Mot de passe/), 'bloc1-2026')
}

describe('UtilisateursPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('affiche la pharmacie de chaque compte satellite', async () => {
    serveur()
    rendre(<UtilisateursPage />, { role: 'ADMIN' })
    expect(await screen.findByRole('columnheader', { name: 'Pharmacie' })).toBeInTheDocument()
    const ligne = screen.getByRole('row', { name: /bloc2/ })
    expect(within(ligne).getByText('Chirurgie – Bloc 2')).toBeInTheDocument()
    expect(within(ligne).getByText('Pharmacie satellite')).toBeInTheDocument()
  })

  it('crée un compte de pharmacie satellite rattaché à son bloc', async () => {
    const fetchMock = serveur()
    rendre(<UtilisateursPage />, { role: 'ADMIN' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Créer le compte' }))
    const fenetre = screen.getByRole('dialog')
    await remplir(user, fenetre)

    expect(within(fenetre).queryByLabelText(/^Pharmacie/)).not.toBeInTheDocument()
    await user.selectOptions(within(fenetre).getByLabelText(/Rôle/), 'Pharmacie satellite')
    const pharmacie = within(fenetre).getByLabelText(/^Pharmacie/)
    expect(within(pharmacie).queryByRole('option', { name: 'Pharmacie centrale' })).not.toBeInTheDocument()
    expect(within(pharmacie).queryByRole('option', { name: 'Chirurgie – Bloc 2' })).not.toBeInTheDocument()
    await user.selectOptions(pharmacie, 'Chirurgie – Bloc 1')
    await user.click(within(fenetre).getByRole('button', { name: 'Créer le compte' }))

    await vi.waitFor(() => expect(appels(fetchMock, 'POST', '/api/utilisateurs')).toHaveLength(1))
    const corps = JSON.parse(String((appels(fetchMock, 'POST', '/api/utilisateurs')[0][1] as RequestInit).body))
    expect(corps).toMatchObject({ username: 'bloc1', role: 'SATELLITE', emplacementId: 5 })
  })

  it("n'attache aucune pharmacie aux autres rôles", async () => {
    const fetchMock = serveur()
    rendre(<UtilisateursPage />, { role: 'ADMIN' })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Créer le compte' }))
    const fenetre = screen.getByRole('dialog')
    await remplir(user, fenetre)
    await user.selectOptions(within(fenetre).getByLabelText(/Rôle/), 'Pharmacie satellite')
    await user.selectOptions(within(fenetre).getByLabelText(/^Pharmacie/), 'Chirurgie – Bloc 1')
    await user.selectOptions(within(fenetre).getByLabelText(/Rôle/), 'Préparateur')

    expect(within(fenetre).queryByLabelText(/^Pharmacie/)).not.toBeInTheDocument()
    await user.click(within(fenetre).getByRole('button', { name: 'Créer le compte' }))

    await vi.waitFor(() => expect(appels(fetchMock, 'POST', '/api/utilisateurs')).toHaveLength(1))
    const corps = JSON.parse(String((appels(fetchMock, 'POST', '/api/utilisateurs')[0][1] as RequestInit).body))
    expect(corps).toMatchObject({ role: 'PREPARATEUR', emplacementId: null })
  })
})
