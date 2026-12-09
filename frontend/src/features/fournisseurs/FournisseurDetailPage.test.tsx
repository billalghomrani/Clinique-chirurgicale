import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatMontant } from '../../format'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import FournisseurDetailPage from './FournisseurDetailPage'

const MEDIPLUS = {
  id: 4,
  nom: 'MediPlus',
  telephone: '021 00 00 00',
  adresse: 'Alger',
  registreCommerce: null,
  notes: null,
  actif: true,
  delaiHabituelJours: 5,
}

const COMPRESSE = {
  id: 1,
  code: 'P-001',
  nom: 'Compresse stérile',
  formeDosage: '10x10 cm',
  uniteBase: 'pièce',
  unitesParBoite: 10,
  actif: true,
}

const TARIF = {
  produitId: 1,
  produitCode: 'P-001',
  produitNom: 'Compresse stérile',
  unitesParBoite: 10,
  prixBoite: 120,
  modifieLe: '2026-12-05T09:30:00Z',
  dernierPrixReelBoite: 130,
  dernierPrixReelDate: '2026-12-01',
}

function routes(tarifs: unknown[] = [TARIF]) {
  return {
    'GET /api/fournisseurs/4': () => json(200, MEDIPLUS),
    'GET /api/fournisseurs/4/tarifs': () => json(200, tarifs),
    'GET /api/produits': () => json(200, { content: [COMPRESSE], total: 1, page: 0, size: 8 }),
    'PUT /api/fournisseurs/4/tarifs/1': (init: RequestInit) =>
      json(200, { ...TARIF, prixBoite: JSON.parse(String(init.body)).prixBoite }),
  }
}

/** Texte tel que Testing Library le compare : espaces insécables ramenées à des espaces. */
const montant = (n: number) => formatMontant(n).replace(/\s/g, ' ')

const afficher = (role: 'PHARMACIEN' | 'PREPARATEUR' = 'PHARMACIEN') =>
  rendre(<FournisseurDetailPage />, { role, route: '/fournisseurs/4', chemin: '/fournisseurs/:id' })

describe('FournisseurDetailPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('ajoute un tarif indicatif et recharge la liste', async () => {
    const fetchMock = mockFetch(routes([]))
    afficher()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Ajouter un tarif' }))
    const fenetre = screen.getByRole('dialog')
    await user.type(within(fenetre).getByLabelText('Rechercher le produit'), 'comp')
    await user.click(await within(fenetre).findByRole('button', { name: 'Choisir Compresse stérile' }))
    await user.type(within(fenetre).getByLabelText(/^Prix indicatif d'une boîte/), '1200')
    await user.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(appels(fetchMock, 'PUT', '/api/fournisseurs/4/tarifs/1')).toHaveLength(1))
    const init = appels(fetchMock, 'PUT', '/api/fournisseurs/4/tarifs/1')[0][1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({ prixBoite: 1200 })
    await waitFor(() => expect(appels(fetchMock, 'GET', '/api/fournisseurs/4/tarifs')).toHaveLength(2))
  })

  it('affiche le dernier prix réellement payé', async () => {
    mockFetch(routes())
    afficher()
    expect(await screen.findByText('Compresse stérile')).toBeInTheDocument()
    expect(screen.getByText(montant(130))).toBeInTheDocument()
    expect(screen.getByText('01/12/2026')).toBeInTheDocument()
    expect(screen.getByText(montant(120))).toBeInTheDocument()
    expect(screen.getByText('5 jours')).toBeInTheDocument()
  })

  it('le préparateur consulte les tarifs sans pouvoir les modifier', async () => {
    mockFetch(routes())
    afficher('PREPARATEUR')
    expect(await screen.findByText('Compresse stérile')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter un tarif' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument()
  })
})
