import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { RetourResumeDto } from './api'
import RetoursPage from './RetoursPage'

const RETOUR: RetourResumeDto = {
  id: 7,
  numero: 'RET-2026-00007',
  emplacementId: 5,
  pharmacie: 'Chirurgie – Bloc 1',
  statut: 'ENVOYE',
  date: '2026-12-08T10:00:00+01:00',
  creePar: 'bloc1',
  nombreLignes: 2,
  quantite: 14,
  valeur: 70,
  traiteLe: null,
}

const page = (content: RetourResumeDto[]) => json(200, { content, total: content.length, page: 0, size: 20 })

describe('RetoursPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('la centrale voit les retours à décider et filtre par pharmacie', async () => {
    const fetchMock = mockFetch({
      'GET /api/retours': () => page([RETOUR]),
      'GET /api/emplacements': () =>
        json(200, [
          { id: 1, type: 'CENTRAL', nom: 'Pharmacie centrale', actif: true },
          { id: 5, type: 'SATELLITE', nom: 'Chirurgie – Bloc 1', actif: true },
        ]),
    })
    rendre(<RetoursPage />, { role: 'PHARMACIEN' })
    expect(await screen.findByText('RET-2026-00007')).toBeInTheDocument()
    expect(screen.getAllByText('À décider')).toHaveLength(2)
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByLabelText('Pharmacie'), 'Chirurgie – Bloc 1')
    await waitFor(() =>
      expect(appels(fetchMock, 'GET', '/api/retours').some(([url]) => String(url).includes('emplacementId=5'))).toBe(true),
    )
  })

  it('la pharmacie satellite peut créer un retour, sans filtre par pharmacie', async () => {
    const fetchMock = mockFetch({ 'GET /api/retours': () => page([]) })
    rendre(<RetoursPage />, { role: 'SATELLITE' })
    expect(await screen.findByText('Aucun retour')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Nouveau retour' })).toHaveAttribute('href', '/retours/nouveau')
    expect(screen.queryByLabelText('Pharmacie')).not.toBeInTheDocument()
    expect(appels(fetchMock, 'GET', '/api/emplacements')).toHaveLength(0)
  })
})
