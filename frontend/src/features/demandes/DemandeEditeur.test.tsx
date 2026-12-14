import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import DemandeEditeur from './DemandeEditeur'

const SERINGUE = {
  produitId: 3,
  code: 'P00003',
  nom: 'Seringue 5 ml',
  formeDosage: null,
  uniteBase: 'pièce',
  unitesParBoite: 100,
  quantiteCentrale: 1200,
}

const brouillon = { id: 7, numero: 'DEM-2026-00007', statut: 'BROUILLON', lignes: [], envois: [] }

type Utilisateur = ReturnType<typeof userEvent.setup>

function Lieu() {
  return <p data-testid="lieu">{useLocation().pathname}</p>
}

function afficher() {
  return rendre(
    <>
      <DemandeEditeur />
      <Lieu />
    </>,
    { role: 'SATELLITE', route: '/demandes/nouvelle' },
  )
}

/** Colle le texte d'un coup : la frappe lettre par lettre dépasse le délai quand toute la suite tourne. */
async function saisir(user: Utilisateur, champ: HTMLElement, texte: string) {
  await user.click(champ)
  await user.paste(texte)
}

async function choisirSeringue(user: Utilisateur) {
  const recherche = screen.getByLabelText('Ajouter un produit')
  await user.clear(recherche)
  await saisir(user, recherche, 'seri')
  await user.click(await screen.findByRole('button', { name: 'Ajouter Seringue 5 ml' }))
}

describe('DemandeEditeur', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("ajoute un produit et montre l'équivalent en boîtes et le stock central", async () => {
    mockFetch({ 'GET /api/demandes/produits': () => json(200, [SERINGUE]) })
    afficher()
    const user = userEvent.setup()
    await saisir(user, screen.getByLabelText('Ajouter un produit'), 'seri')
    expect(await screen.findByText('Stock central : 12 boîtes')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ajouter Seringue 5 ml' }))

    const quantite = screen.getByLabelText('Quantité, Seringue 5 ml')
    expect(quantite).toHaveFocus()
    await saisir(user, quantite, '250')
    const ligne = quantite.closest('tr')!
    expect(within(ligne).getByText('2 boîtes + 50 pièces')).toBeInTheDocument()
    expect(within(ligne).getByText('12 boîtes')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Stock central' })).toBeInTheDocument()
  })

  it('ne fait pas deux lignes pour le même produit', async () => {
    mockFetch({ 'GET /api/demandes/produits': () => json(200, [SERINGUE]) })
    afficher()
    const user = userEvent.setup()
    await choisirSeringue(user)
    await saisir(user, screen.getByLabelText('Quantité, Seringue 5 ml'), '40')
    await choisirSeringue(user)

    expect(screen.getAllByLabelText('Quantité, Seringue 5 ml')).toHaveLength(1)
    expect(screen.getByLabelText('Quantité, Seringue 5 ml')).toHaveValue('40')
    expect(screen.getByLabelText('Quantité, Seringue 5 ml')).toHaveFocus()
  })

  it('enregistre puis envoie la demande à la pharmacie centrale', async () => {
    const fetchMock = mockFetch({
      'GET /api/demandes/produits': () => json(200, [SERINGUE]),
      'POST /api/demandes': () => json(201, brouillon),
      'POST /api/demandes/7/envoyer': () => json(200, { ...brouillon, statut: 'ENVOYEE' }),
    })
    afficher()
    const user = userEvent.setup()
    await user.click(screen.getByRole('checkbox', { name: /Urgent/ }))
    await choisirSeringue(user)
    await saisir(user, screen.getByLabelText('Quantité, Seringue 5 ml'), '250')
    await user.click(screen.getByRole('button', { name: 'Envoyer à la pharmacie centrale' }))

    await waitFor(() => expect(screen.getByTestId('lieu')).toHaveTextContent('/demandes/7'))
    const creation = appels(fetchMock, 'POST', '/api/demandes')
    expect(creation).toHaveLength(1)
    expect(JSON.parse(String((creation[0][1] as RequestInit).body))).toEqual({
      urgent: true,
      note: null,
      lignes: [{ produitId: 3, quantite: 250 }],
    })
    expect(appels(fetchMock, 'POST', '/api/demandes/7/envoyer')).toHaveLength(1)
  })

  it("n'envoie pas une ligne sans quantité", async () => {
    mockFetch({ 'GET /api/demandes/produits': () => json(200, [SERINGUE]) })
    afficher()
    const user = userEvent.setup()
    await choisirSeringue(user)

    expect(screen.getByRole('button', { name: 'Envoyer à la pharmacie centrale' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
  })

  it('ajoute les produits sous le seuil avec la quantité suggérée, sans toucher aux lignes déjà saisies', async () => {
    const fetchMock = mockFetch({
      'GET /api/demandes/produits': () => json(200, [SERINGUE]),
      'GET /api/demandes/suggestions': () =>
        json(200, [
          { ...SERINGUE, quantitePharmacie: 40, seuilMin: 100, seuilMax: 300, quantiteSuggeree: 260 },
          {
            produitId: 9,
            code: 'P00009',
            nom: 'Compresse stérile',
            formeDosage: null,
            uniteBase: 'pièce',
            unitesParBoite: 1,
            quantiteCentrale: 500,
            quantitePharmacie: 0,
            seuilMin: 20,
            seuilMax: null,
            quantiteSuggeree: 40,
          },
        ]),
      'POST /api/demandes': () => json(201, brouillon),
    })
    afficher()
    const user = userEvent.setup()
    await choisirSeringue(user)
    await saisir(user, screen.getByLabelText('Quantité, Seringue 5 ml'), '150')
    await user.click(screen.getByRole('button', { name: 'Ajouter les produits sous le seuil' }))

    expect(await screen.findByLabelText('Quantité, Compresse stérile')).toHaveValue('40')
    expect(screen.getByLabelText('Quantité, Seringue 5 ml')).toHaveValue('150')
    expect(screen.getByText('Mon stock : 0 pièce (seuil 20 pièces)')).toBeInTheDocument()
    expect(await screen.findByText('1 produit sous le seuil ajouté.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/demandes')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/demandes')[0][1] as RequestInit).body)).lignes).toEqual([
      { produitId: 3, quantite: 150 },
      { produitId: 9, quantite: 40 },
    ])
  })
})
