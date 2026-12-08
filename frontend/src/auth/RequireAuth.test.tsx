import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EVENEMENT_NON_AUTHENTIFIE } from '../api/client'
import { json, mockFetch } from '../test/fetchMock'
import { AuthProvider } from './AuthContext'
import RequireAuth from './RequireAuth'

function afficher() {
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/stock']}>
        <Routes>
          <Route path="/connexion" element={<p>page connexion</p>} />
          <Route element={<RequireAuth />}>
            <Route path="/stock" element={<p>page stock</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
}

describe('RequireAuth', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('redirige vers la connexion sans session', async () => {
    mockFetch({ 'GET /api/auth/me': () => json(401) })
    afficher()
    expect(await screen.findByText('page connexion')).toBeInTheDocument()
  })

  it('redirige quand la session expire', async () => {
    mockFetch({
      'GET /api/auth/me': () => json(200, { id: 1, username: 'a', nomComplet: 'A', role: 'PHARMACIEN' }),
    })
    afficher()
    expect(await screen.findByText('page stock')).toBeInTheDocument()
    act(() => {
      window.dispatchEvent(new Event(EVENEMENT_NON_AUTHENTIFIE))
    })
    expect(await screen.findByText('page connexion')).toBeInTheDocument()
  })
})
