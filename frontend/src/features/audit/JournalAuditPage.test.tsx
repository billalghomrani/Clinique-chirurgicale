import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { LigneAuditDto } from './api'
import JournalAuditPage from './JournalAuditPage'

const ligne = (x: Partial<LigneAuditDto>): LigneAuditDto => ({
  id: 1,
  date: '2026-12-08T10:15:00+01:00',
  utilisateur: 'Amina Pharmacienne',
  action: 'VALIDATION_DEMANDE',
  entite: 'DEMANDE',
  entiteId: 42,
  reference: 'DEM-2026-00042',
  details: 'Seringue 5 ml : demandé 250, accordé 200 (STOCK_INSUFFISANT)',
  ...x,
})

const VALEURS = {
  actions: ['MODIFICATION_PRODUIT', 'VALIDATION_DEMANDE'],
  entites: ['DEMANDE', 'PRODUIT'],
  utilisateurs: [{ id: 3, nom: 'Amina Pharmacienne' }],
}

describe('JournalAuditPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('montre qui a fait quoi, avec un lien vers le document et la comparaison avant / après', async () => {
    mockFetch({
      'GET /api/audit/valeurs': () => json(200, VALEURS),
      'GET /api/audit': () =>
        json(200, {
          content: [
            ligne({}),
            ligne({
              id: 2,
              action: 'MODIFICATION_PRODUIT',
              entite: 'PRODUIT',
              entiteId: 8,
              reference: 'P00008',
              details: 'Avant : seuil min 0\nAprès : seuil min 40',
            }),
          ],
          total: 2,
          page: 0,
          size: 50,
        }),
    })
    rendre(<JournalAuditPage />, { role: 'ADMIN', route: '/parametres/audit' })
    expect(await screen.findByText('2 opérations')).toBeInTheDocument()
    expect(screen.getByText('Demande validée', { selector: '.badge' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'DEM-2026-00042' })).toHaveAttribute('href', '/demandes-pharmacies/42')
    expect(screen.getByRole('link', { name: 'P00008' })).toHaveAttribute('href', '/produits/8')
    const comparaison = screen.getByText('seuil min 40').closest('dl') as HTMLElement
    expect(within(comparaison).getByText('Avant')).toBeInTheDocument()
    expect(within(comparaison).getByText('seuil min 0')).toBeInTheDocument()
    expect(screen.getAllByText(/^08\/12\/2026 \d\d:15$/).length).toBe(2)
  })

  it('filtre par objet, action, utilisateur et période, puis efface les filtres', async () => {
    const fetchMock = mockFetch({
      'GET /api/audit/valeurs': () => json(200, VALEURS),
      'GET /api/audit': () => json(200, { content: [], total: 0, page: 0, size: 50 }),
    })
    rendre(<JournalAuditPage />, { role: 'PHARMACIEN', route: '/parametres/audit' })
    expect(await screen.findByText('Aucune opération enregistrée pour l’instant.')).toBeInTheDocument()
    const user = userEvent.setup()
    await screen.findByRole('option', { name: 'Produit' })
    await user.selectOptions(screen.getByLabelText('Objet'), 'PRODUIT')
    await user.selectOptions(screen.getByLabelText('Action'), 'MODIFICATION_PRODUIT')
    await user.selectOptions(screen.getByLabelText('Utilisateur'), '3')
    fireEvent.change(screen.getByLabelText('Du'), { target: { value: '2026-12-01' } })
    expect(await screen.findByText('Aucune opération ne correspond à ces filtres.')).toBeInTheDocument()
    const dernier = new URL(String(appels(fetchMock, 'GET', '/api/audit').at(-1)?.[0]), 'http://localhost')
    expect(dernier.searchParams.get('entite')).toBe('PRODUIT')
    expect(dernier.searchParams.get('action')).toBe('MODIFICATION_PRODUIT')
    expect(dernier.searchParams.get('utilisateurId')).toBe('3')
    expect(dernier.searchParams.get('du')).toBe('2026-12-01')
    await user.click(screen.getByRole('button', { name: 'Effacer les filtres' }))
    expect(screen.getByLabelText('Objet')).toHaveValue('')
    expect(await screen.findByText('Aucune opération enregistrée pour l’instant.')).toBeInTheDocument()
  })
})
