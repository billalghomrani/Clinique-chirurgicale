import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AuthContext, type AuthValeur, type Role } from '../auth/AuthContext'
import Sidebar from './Sidebar'

function afficher(role: Role) {
  const valeur: AuthValeur = {
    me: { id: 1, username: 'u', nomComplet: 'U', role },
    chargement: false,
    connecter: async () => {},
    deconnecter: async () => {},
    aRole: (...roles) => roles.includes(role),
  }
  render(
    <AuthContext.Provider value={valeur}>
      <MemoryRouter initialEntries={['/stock']}>
        <Sidebar />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('Sidebar', () => {
  it('cache les paramètres au préparateur', () => {
    afficher('PREPARATEUR')
    expect(screen.getByRole('link', { name: 'Stock' })).toBeInTheDocument()
    expect(screen.queryByText('Paramètres')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Utilisateurs' })).not.toBeInTheDocument()
  })

  it("montre les paramètres à l'administrateur", () => {
    afficher('ADMIN')
    expect(screen.getByText('Paramètres')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Services et blocs' })).toHaveAttribute('href', '/parametres/services')
  })

  it('marque la page ouverte', () => {
    afficher('PHARMACIEN')
    expect(screen.getByRole('link', { name: 'Stock' })).toHaveAttribute('aria-current', 'page')
  })
})
