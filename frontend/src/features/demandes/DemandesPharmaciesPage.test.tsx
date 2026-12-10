import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import DemandesPharmaciesPage from './DemandesPharmaciesPage'

const resume = (r: Record<string, unknown>) => ({
  id: 7,
  numero: 'DEM-2026-00007',
  emplacementNom: 'Chirurgie – Bloc 1',
  statut: 'ENVOYEE',
  urgent: false,
  creeLe: '2026-12-08T09:00:00+01:00',
  envoyeeLe: '2026-12-08T09:05:00+01:00',
  expedieeLe: null,
  nombreLignes: 3,
  ...r,
})

function serveur() {
  return mockFetch({
    'GET /api/demandes': (_init, url) =>
      json(200, {
        content:
          url.searchParams.get('aTraiter') === 'true'
            ? [resume({ id: 8, numero: 'DEM-2026-00008', urgent: true, emplacementNom: 'Chirurgie – Bloc 2' }), resume({})]
            : [resume({ id: 3, numero: 'DEM-2026-00003', statut: 'RECUE' })],
        total: 2,
        page: 0,
        size: 20,
      }),
    'GET /api/emplacements': () =>
      json(200, [
        { id: 1, type: 'CENTRAL', nom: 'Pharmacie centrale', actif: true },
        { id: 5, type: 'SATELLITE', nom: 'Chirurgie – Bloc 1', actif: true },
        { id: 6, type: 'SATELLITE', nom: 'Chirurgie – Bloc 2', actif: true },
      ]),
  })
}

const urls = (fetchMock: ReturnType<typeof mockFetch>) =>
  fetchMock.mock.calls.map(([u]) => new URL(String(u), 'http://localhost')).filter((u) => u.pathname === '/api/demandes')

describe('DemandesPharmaciesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('ouvre sur les demandes à traiter, urgentes signalées', async () => {
    const fetchMock = serveur()
    rendre(<DemandesPharmaciesPage />)

    const urgente = (await screen.findByText('DEM-2026-00008')).closest('tr')!
    expect(within(urgente).getByText('Urgent')).toBeInTheDocument()
    expect(within(urgente).getByText('Chirurgie – Bloc 2')).toBeInTheDocument()
    expect(within(screen.getByText('DEM-2026-00007').closest('tr')!).queryByText('Urgent')).not.toBeInTheDocument()
    expect(urls(fetchMock).every((u) => u.searchParams.get('aTraiter') === 'true')).toBe(true)
    expect(screen.getByRole('button', { name: 'À traiter' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('montre toutes les demandes, filtrées par pharmacie', async () => {
    const fetchMock = serveur()
    rendre(<DemandesPharmaciesPage />)
    const user = userEvent.setup()
    await screen.findByText('DEM-2026-00008')

    await user.click(screen.getByRole('button', { name: 'Toutes' }))
    expect(await screen.findByText('DEM-2026-00003')).toBeInTheDocument()
    await user.selectOptions(await screen.findByLabelText('Pharmacie'), 'Chirurgie – Bloc 2')

    await waitFor(() => expect(urls(fetchMock).some((u) => u.searchParams.get('emplacementId') === '6')).toBe(true))
    expect(urls(fetchMock).at(-1)!.searchParams.get('aTraiter')).toBeNull()
  })
})
