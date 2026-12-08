import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fr from '../../i18n/fr.json'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import FournisseursPage from './FournisseursPage'

const MEDIPLUS = { id: 4, nom: 'MediPlus', telephone: '021 00 00 00', adresse: 'Alger', registreCommerce: null, notes: null, actif: true }

describe('FournisseursPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('affiche le conflit de nom dans la fenêtre', async () => {
    mockFetch({
      'GET /api/fournisseurs': () => json(200, [MEDIPLUS]),
      'POST /api/fournisseurs': () => json(409, { code: 'FOURNISSEUR_EXISTE', detail: 'existe' }),
    })
    rendre(<FournisseursPage />, { role: 'PHARMACIEN' })
    const user = userEvent.setup()

    expect(await screen.findByText('MediPlus')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nouveau fournisseur' }))
    const fenetre = screen.getByRole('dialog')
    await user.type(within(fenetre).getByLabelText(/^Nom/), 'mediplus')
    await user.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))

    expect(await within(fenetre).findByRole('alert')).toHaveTextContent(fr.erreurs.FOURNISSEUR_EXISTE)
  })

  it('le préparateur consulte sans pouvoir créer', async () => {
    mockFetch({ 'GET /api/fournisseurs': () => json(200, [MEDIPLUS]) })
    rendre(<FournisseursPage />, { role: 'PREPARATEUR' })
    expect(await screen.findByText('MediPlus')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nouveau fournisseur' })).not.toBeInTheDocument()
  })
})
