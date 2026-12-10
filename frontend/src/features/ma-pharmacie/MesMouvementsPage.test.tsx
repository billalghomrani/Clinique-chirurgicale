import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import MesMouvementsPage from './MesMouvementsPage'

const RECEPTION = {
  id: 40,
  date: '2026-12-08T09:30:00+01:00',
  type: 'RECEPTION_ENVOI',
  produitId: 1,
  produitCode: 'P00001',
  produitNom: 'Céfazoline 1 g',
  lotId: 1,
  numeroLot: 'L1',
  quantite: 20,
  sourceNom: 'En transit',
  destinationNom: 'Chirurgie – Bloc 1',
  utilisateur: 'bloc1',
  documentType: 'DEMANDE',
  documentId: 7,
}

describe('MesMouvementsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('liste les mouvements de la pharmacie, avec un lien vers la demande', async () => {
    mockFetch({ 'GET /api/ma-pharmacie/mouvements': () => json(200, { content: [RECEPTION], total: 1, page: 0, size: 30 }) })
    rendre(<MesMouvementsPage />, { role: 'SATELLITE' })

    const ligne = (await screen.findByText('Réception par la pharmacie')).closest('tr')!
    expect(within(ligne).getByText('En transit → Chirurgie – Bloc 1')).toBeInTheDocument()
    // La fiche produit centrale n'est pas ouverte aux pharmacies satellites.
    expect(within(ligne).queryByRole('link', { name: 'Céfazoline 1 g' })).not.toBeInTheDocument()
    expect(within(ligne).getByText('Céfazoline 1 g')).toBeInTheDocument()
    expect(within(ligne).getByRole('link', { name: 'Voir la demande' })).toHaveAttribute('href', '/demandes/7')
  })
})
