import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import DataTable from './DataTable'

type Ligne = { id: number; nom: string; quantite: number }

const colonnes = [
  { cle: 'nom', titre: 'Produit' },
  { cle: 'quantite', titre: 'Quantité', alignement: 'end' as const, rendu: (l: Ligne) => `${l.quantite} pièces` },
]

describe('DataTable', () => {
  it('affiche le contenu vide sans ligne', () => {
    render(<DataTable<Ligne> colonnes={colonnes} lignes={[]} vide={<p>Aucun produit</p>} cleLigne={(l) => l.id} />)
    expect(screen.getByText('Aucun produit')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('affiche les lignes et ouvre une ligne au clic', async () => {
    const onLigne = vi.fn()
    const lignes = [{ id: 7, nom: 'Compresse', quantite: 300 }]
    render(
      <DataTable<Ligne> colonnes={colonnes} lignes={lignes} vide="vide" cleLigne={(l) => l.id} onLigne={onLigne} />,
    )
    expect(screen.getByRole('columnheader', { name: 'Quantité' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '300 pièces' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('cell', { name: 'Compresse' }))
    expect(onLigne).toHaveBeenCalledWith(lignes[0])
  })
})
