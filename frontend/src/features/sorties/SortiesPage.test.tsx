import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { rendre } from '../../test/rendu'
import SortiesPage from './SortiesPage'

const SORTIE = {
  id: 12,
  numero: 'SOR-2026-00012',
  date: '2026-12-08T10:00:00+01:00',
  emplacementId: 5,
  pharmacie: 'Chirurgie – Bloc 1',
  demandeurType: 'MEDECIN',
  demandeurNom: 'Karim Benali',
  patientNom: 'Mme Kaci',
  numeroDossier: 'D-77',
  service: 'Chirurgie',
  nombreProduits: 2,
  quantiteRemise: 7,
  quantiteRetournee: 1,
  incomplete: true,
  creePar: 'bloc1',
}

function serveur() {
  return mockFetch({
    'GET /api/sorties': () => json(200, { content: [SORTIE], total: 1, page: 0, size: 20 }),
    'GET /api/emplacements': () => json(200, [{ id: 5, type: 'SATELLITE', nom: 'Chirurgie – Bloc 1', actif: true }]),
    'GET /api/sorties/totaux': () =>
      json(200, [{ demandeurType: 'MEDECIN', demandeurNom: 'Karim Benali', personnelId: 8, nombreSorties: 3, quantiteNette: 12, valeurNette: 240 }]),
  })
}

describe('SortiesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('la centrale voit la pharmacie, et les totaux par personne', async () => {
    serveur()
    rendre(<SortiesPage />, { role: 'PHARMACIEN' })
    const ligne = (await screen.findByText('SOR-2026-00012')).closest('tr')!
    expect(within(ligne).getByText('Chirurgie – Bloc 1')).toBeInTheDocument()
    expect(within(ligne).getByText('Mme Kaci · D-77')).toBeInTheDocument()
    expect(within(ligne).getByText('Incomplète')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Nouvelle sortie/ })).not.toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('tab', { name: 'Totaux par personne' }))
    const total = (await screen.findByText('Karim Benali')).closest('tr')!
    expect(within(total).getByText('12')).toBeInTheDocument()
  })

  it('la pharmacie satellite crée une sortie et ne filtre pas par pharmacie', async () => {
    serveur()
    rendre(<SortiesPage />, { role: 'SATELLITE' })
    await screen.findByText('SOR-2026-00012')
    expect(screen.getByRole('link', { name: /Nouvelle sortie/ })).toHaveAttribute('href', '/sorties/nouvelle')
    expect(screen.queryByLabelText('Pharmacie')).not.toBeInTheDocument()
  })
})
