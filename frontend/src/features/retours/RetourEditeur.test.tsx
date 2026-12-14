import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import type { LotEmplacementDto } from '../ma-pharmacie/api'
import RetourEditeur from './RetourEditeur'

const lot = (x: Partial<LotEmplacementDto>): LotEmplacementDto => ({
  produitId: 3,
  produitCode: 'P00003',
  produitNom: 'Seringue 5 ml',
  uniteBase: 'pièce',
  unitesParBoite: 100,
  lotId: 2,
  numeroLot: 'LOIN',
  datePeremption: '2031-01-31',
  quantite: 40,
  formeDosage: null,
  bloque: false,
  ...x,
})

const STOCK = [
  lot({}),
  lot({ produitId: 4, produitCode: 'P00004', produitNom: 'Paracétamol 1 g', lotId: 3, numeroLot: 'VIEUX', datePeremption: '2020-01-31', quantite: 6 }),
]

describe('RetourEditeur', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("propose les lots périmés en entier avec leur raison et envoie le retour", async () => {
    const fetchMock = mockFetch({
      'GET /api/ma-pharmacie/stock': () => json(200, STOCK),
      'POST /api/retours': () => json(201, { id: 9, numero: 'RET-2026-00009' }),
    })
    rendre(<RetourEditeur />, { role: 'SATELLITE', route: '/retours/nouveau' })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Envoyer à la pharmacie centrale' }))
    expect(screen.getByText('Ajoutez au moins un lot à rendre.')).toBeInTheDocument()

    await user.click(await screen.findByLabelText('Voir le lot périmé ou bloqué (1)'))
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(screen.getByLabelText('Quantité, Paracétamol 1 g VIEUX')).toHaveValue('6')
    expect(screen.getByLabelText('Raison, Paracétamol 1 g')).toHaveValue('Périmé')

    await user.click(screen.getByLabelText('Voir le lot périmé ou bloqué (1)'))
    await user.type(screen.getByLabelText('Chercher dans votre stock'), 'serin')
    await user.click(await screen.findByRole('button', { name: 'Ajouter' }))
    const quantite = screen.getByLabelText('Quantité, Seringue 5 ml LOIN')
    await user.clear(quantite)
    await user.type(quantite, '41')
    expect(screen.getByText('Plus que votre stock')).toBeInTheDocument()
    await user.clear(quantite)
    await user.type(quantite, '20')
    await user.click(screen.getByRole('button', { name: 'Envoyer à la pharmacie centrale' }))
    expect(screen.getByText('Indiquez la raison')).toBeInTheDocument()
    expect(appels(fetchMock, 'POST', '/api/retours')).toHaveLength(0)

    await user.type(screen.getByLabelText('Raison, Seringue 5 ml'), 'Surplus')
    await user.selectOptions(screen.getByLabelText('État, Seringue 5 ml'), 'Ouvert')
    await user.click(screen.getByRole('button', { name: 'Envoyer à la pharmacie centrale' }))
    await waitFor(() => expect(appels(fetchMock, 'POST', '/api/retours')).toHaveLength(1))
    expect(JSON.parse(String((appels(fetchMock, 'POST', '/api/retours')[0][1] as RequestInit).body))).toEqual({
      note: null,
      lignes: [
        { lotId: 3, quantite: 6, etat: 'INTACT', motif: 'Périmé' },
        { lotId: 2, quantite: 20, etat: 'OUVERT', motif: 'Surplus' },
      ],
    })
  })
})
