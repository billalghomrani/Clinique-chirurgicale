import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch } from './client'

function reponse(status: number, corps?: unknown) {
  return new Response(corps === undefined ? null : JSON.stringify(corps), {
    status,
    headers: corps === undefined ? {} : { 'Content-Type': 'application/problem+json' },
  })
}

describe('apiFetch', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  it('transforme un ProblemDetail en ApiError', async () => {
    fetchMock.mockResolvedValue(reponse(409, { code: 'PRODUIT_CODE_EXISTE', detail: 'x' }))
    const erreur = await apiFetch('/api/produits').catch((e: unknown) => e)
    expect(erreur).toBeInstanceOf(ApiError)
    expect(erreur).toMatchObject({ status: 409, code: 'PRODUIT_CODE_EXISTE', detail: 'x' })
  })

  it('envoie le jeton CSRF et le corps JSON', async () => {
    document.cookie = 'XSRF-TOKEN=abc'
    fetchMock.mockResolvedValue(reponse(201, { id: 1 }))
    const resultat = await apiFetch<{ id: number }>('/api/fournisseurs', { method: 'POST', json: { nom: 'A' } })
    expect(resultat).toEqual({ id: 1 })
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const entetes = new Headers(init.headers)
    expect(entetes.get('X-XSRF-TOKEN')).toBe('abc')
    expect(entetes.get('Content-Type')).toBe('application/json')
    expect(init.body).toBe('{"nom":"A"}')
    expect(init.credentials).toBe('same-origin')
  })

  it('204 renvoie undefined', async () => {
    fetchMock.mockResolvedValue(reponse(204))
    await expect(apiFetch('/api/auth/logout', { method: 'POST' })).resolves.toBeUndefined()
  })

  it('401 signale la perte de session', async () => {
    fetchMock.mockResolvedValue(reponse(401, { code: 'NON_AUTHENTIFIE' }))
    const ecouteur = vi.fn()
    window.addEventListener('pharma:non-authentifie', ecouteur)
    await expect(apiFetch('/api/stock')).rejects.toBeInstanceOf(ApiError)
    window.removeEventListener('pharma:non-authentifie', ecouteur)
    expect(ecouteur).toHaveBeenCalledTimes(1)
  })

  it('corps illisible : code INCONNUE', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 502 }))
    await expect(apiFetch('/api/stock')).rejects.toMatchObject({ status: 502, code: 'INCONNUE' })
  })
})
