import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fr from '../../i18n/fr.json'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import BonEditeur from './BonEditeur'

const COMPRESSE = {
  id: 1,
  code: 'P-001',
  nom: 'Compresse stérile',
  formeDosage: '10x10 cm',
  uniteBase: 'pièce',
  unitesParBoite: 10,
  prixAchat: 5,
  actif: true,
}

const routes = (creation: (init: RequestInit) => Response) => ({
  'GET /api/produits': () => json(200, { content: [COMPRESSE], total: 1, page: 0, size: 8 }),
  'POST /api/bons-demande': creation,
})

type Utilisateur = ReturnType<typeof userEvent.setup>

/** Colle le texte d'un coup : la frappe lettre par lettre dépasse le délai quand toute la suite tourne. */
async function saisir(user: Utilisateur, champ: HTMLElement, texte: string) {
  await user.click(champ)
  await user.paste(texte)
}

async function ajouterCompresse(user: Utilisateur) {
  await user.click(screen.getByRole('button', { name: 'Ajouter un produit' }))
  const fenetre = screen.getByRole('dialog')
  await saisir(user, within(fenetre).getByLabelText('Rechercher le produit'), 'comp')
  await user.click(await within(fenetre).findByRole('button', { name: 'Ajouter Compresse stérile' }))
}

const afficher = () => rendre(<BonEditeur />, { role: 'PHARMACIEN', route: '/achats/nouveau', chemin: '/achats/nouveau' })

describe('BonEditeur', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('enregistre le brouillon avec les lignes fusionnées', async () => {
    const fetchMock = mockFetch(routes(() => json(201, { id: 12, numero: 'BC-046-2026' })))
    afficher()
    const user = userEvent.setup()
    await saisir(user, screen.getByLabelText(/^Numéro/), 'BC-046-2026')
    await ajouterCompresse(user)
    await ajouterCompresse(user)
    expect(screen.getAllByText('Compresse stérile')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/bons-demande')).toHaveLength(1))
    const corps = JSON.parse(String((appels(fetchMock, 'POST', '/api/bons-demande')[0][1] as RequestInit).body))
    expect(corps).toMatchObject({ numero: 'BC-046-2026', fournisseurId: null, lignes: [{ produitId: 1, mode: 'BOITE', quantite: 2 }] })
  })

  it('affiche le message quand le numéro est déjà utilisé', async () => {
    mockFetch(routes(() => json(409, { code: 'BON_NUMERO_EXISTE', detail: 'existe' })))
    afficher()
    const user = userEvent.setup()
    await saisir(user, screen.getByLabelText(/^Numéro/), 'BC-046-2026')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText(fr.erreurs.BON_NUMERO_EXISTE)).toBeInTheDocument()
  })
})
