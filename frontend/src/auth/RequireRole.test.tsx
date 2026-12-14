import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AuthContext, ROLES_CENTRAUX, type AuthValeur, type Role } from './AuthContext'
import RequireRole, { Accueil } from './RequireRole'

function afficher(role: Role, route: string) {
  const valeur: AuthValeur = {
    me: { id: 1, username: 'u', nomComplet: 'U', role, emplacementId: null, emplacementNom: null },
    chargement: false,
    connecter: async () => {},
    deconnecter: async () => {},
    aRole: (...roles) => roles.includes(role),
  }
  render(
    <AuthContext.Provider value={valeur}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route index element={<Accueil />} />
          <Route path="/tableau-de-bord" element={<p>page tableau de bord</p>} />
          <Route element={<RequireRole roles={ROLES_CENTRAUX} redirection="/ma-pharmacie" />}>
            <Route path="/stock" element={<p>page stock</p>} />
          </Route>
          <Route element={<RequireRole roles={['SATELLITE']} redirection="/" />}>
            <Route path="/ma-pharmacie" element={<p>page ma pharmacie</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('RequireRole', () => {
  it('renvoie la pharmacie satellite vers sa pharmacie depuis un écran central', () => {
    afficher('SATELLITE', '/stock')
    expect(screen.getByText('page ma pharmacie')).toBeInTheDocument()
    expect(screen.queryByText('page stock')).not.toBeInTheDocument()
  })

  it("renvoie l'équipe centrale vers l'accueil depuis un écran satellite", () => {
    afficher('PREPARATEUR', '/ma-pharmacie')
    expect(screen.getByText('page tableau de bord')).toBeInTheDocument()
  })

  it("ouvre le tableau de bord à l'accueil pour la pharmacie satellite", () => {
    afficher('SATELLITE', '/')
    expect(screen.getByText('page tableau de bord')).toBeInTheDocument()
  })

  it("ouvre le tableau de bord à l'accueil pour le préparateur", () => {
    afficher('PREPARATEUR', '/')
    expect(screen.getByText('page tableau de bord')).toBeInTheDocument()
  })
})
