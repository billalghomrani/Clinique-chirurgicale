import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import PersonnelPage from './PersonnelPage'

const BENALI = { id: 8, nom: 'Benali', prenom: 'Karim', nomComplet: 'Karim Benali', categorie: 'MEDECIN', serviceId: 4, serviceNom: 'Chirurgie', numeroPraticien: 'M-1', actif: true }

describe('PersonnelPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('liste le personnel et ajoute une sage-femme', async () => {
    const fetchMock = mockFetch({
      'GET /api/personnel': () => json(200, [BENALI]),
      'GET /api/services': () => json(200, [{ id: 4, nom: 'Chirurgie', actif: true, unites: [] }]),
      'POST /api/personnel': (init) => json(201, { ...BENALI, id: 9, ...JSON.parse(String(init.body)), nomComplet: 'Samia Haddad' }),
    })
    rendre(<PersonnelPage />, { role: 'PHARMACIEN' })
    const ligne = (await screen.findByText('Karim Benali')).closest('tr')!
    expect(within(ligne).getByText('Médecin')).toBeInTheDocument()
    expect(within(ligne).getByText('Chirurgie')).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Ajouter une personne/ }))
    const fenetre = screen.getByRole('dialog')
    await user.click(within(fenetre).getByRole('button', { name: /Ajouter une personne/ }))
    expect(within(fenetre).getByText('Indiquez le nom.')).toBeInTheDocument()
    await user.selectOptions(within(fenetre).getByLabelText(/Catégorie/), 'Sage-femme')
    await user.type(within(fenetre).getByLabelText(/^Nom/), 'Haddad')
    await user.type(within(fenetre).getByLabelText(/Prénom/), 'Samia')
    await user.click(within(fenetre).getByRole('button', { name: /Ajouter une personne/ }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/personnel')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/personnel')[0][1] as RequestInit).body))).toEqual({
      nom: 'Haddad', prenom: 'Samia', categorie: 'SAGE_FEMME', serviceId: null, numeroPraticien: null, actif: true,
    })
  })
})
