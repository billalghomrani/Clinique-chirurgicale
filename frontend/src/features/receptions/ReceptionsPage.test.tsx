import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import ReceptionsPage from './ReceptionsPage'

const resume = (id: number, bonDemandeNumero: string | null) => ({
  id,
  numero: `REC-2026-0000${id}`,
  dateReception: '2026-12-08',
  fournisseurNom: 'MediPlus',
  numeroBl: null,
  nombreLignes: 1,
  valeurTotale: 1200,
  bonDemandeNumero,
})

describe('ReceptionsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('montre le bon de demande livré par chaque réception', async () => {
    mockFetch({
      'GET /api/receptions': () => json(200, { content: [resume(1, 'BC-046-2026'), resume(2, null)], total: 2, page: 0, size: 20 }),
    })
    rendre(<ReceptionsPage />)

    expect(await screen.findByRole('columnheader', { name: 'Bon' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /REC-2026-00001/ })).toHaveTextContent('BC-046-2026')
    expect(screen.getByRole('row', { name: /REC-2026-00002/ })).toHaveTextContent('Sans bon')
  })
})
