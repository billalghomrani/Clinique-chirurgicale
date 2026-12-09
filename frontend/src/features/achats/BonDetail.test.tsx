import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { BonDto } from './api'
import BonDetail from './BonDetail'

const BON: BonDto = {
  id: 9,
  numero: 'BC-046-2026',
  dateBon: '2026-12-01',
  dateEnvoi: '2026-12-01',
  statut: 'RECU_PARTIEL',
  fournisseurId: 4,
  fournisseurNom: 'MediPlus',
  note: null,
  creePar: 'Pharmacienne responsable',
  lignes: [
    {
      id: 1,
      produitId: 1,
      produitCode: 'P-001',
      produitNom: 'Compresse stérile',
      formeDosage: '10x10 cm',
      uniteBase: 'pièce',
      unitesParBoite: 10,
      mode: 'BOITE',
      quantite: 10,
      quantiteUnites: 100,
      recuUnites: 40,
      resteUnites: 60,
    },
  ],
  receptions: [{ id: 3, numero: 'REC-2026-00003', dateReception: '2026-12-05' }],
}

describe('BonDetail', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('clôture le reste après confirmation', async () => {
    const fetchMock = mockFetch({ 'POST /api/bons-demande/9/cloturer': () => json(200, { ...BON, statut: 'CLOTURE' }) })
    rendre(<BonDetail bon={BON} />, { role: 'PHARMACIEN' })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Clôturer le reste' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clôturer le reste' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/bons-demande/9/cloturer')).toHaveLength(1))
  })

  it('affiche le statut « Reçu partiellement »', () => {
    mockFetch({})
    rendre(<BonDetail bon={BON} />, { role: 'PHARMACIEN' })
    expect(screen.getByText('Reçu partiellement')).toBeInTheDocument()
  })

  it('permet de clôturer un bon envoyé dont les livraisons n’ont apporté que des produits hors bon', () => {
    mockFetch({})
    const envoye: BonDto = { ...BON, statut: 'ENVOYE', lignes: [{ ...BON.lignes[0], recuUnites: 0, resteUnites: 100 }] }
    rendre(<BonDetail bon={envoye} />, { role: 'PHARMACIEN' })
    expect(screen.getByRole('button', { name: 'Clôturer le reste' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Annuler le bon' })).not.toBeInTheDocument()
  })

  it('ne propose pas de clôturer un bon envoyé sans aucune livraison', () => {
    mockFetch({})
    rendre(<BonDetail bon={{ ...BON, statut: 'ENVOYE', receptions: [] }} />, { role: 'PHARMACIEN' })
    expect(screen.queryByRole('button', { name: 'Clôturer le reste' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Annuler le bon' })).toBeInTheDocument()
  })

  it('le préparateur ne voit pas les actions', () => {
    mockFetch({})
    rendre(<BonDetail bon={BON} />, { role: 'PREPARATEUR' })
    expect(screen.getByText('Compresse stérile')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clôturer le reste' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réimprimer' })).not.toBeInTheDocument()
  })

  it('affiche commandé, reçu et reste en boîtes', () => {
    mockFetch({})
    rendre(<BonDetail bon={BON} />, { role: 'PHARMACIEN' })
    expect(screen.getByText('10 boîtes')).toBeInTheDocument()
    expect(screen.getByText('4 boîtes')).toBeInTheDocument()
    expect(screen.getByText('6 boîtes')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'REC-2026-00003' })).toHaveAttribute('href', '/receptions/3')
  })
})
