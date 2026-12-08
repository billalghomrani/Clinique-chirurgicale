import { vi } from 'vitest'

type Gestionnaire = (init: RequestInit, url: URL) => Response | Promise<Response>

/** Réponse JSON (ou vide si corps absent) pour les faux appels réseau des tests. */
export function json(status: number, corps?: unknown): Response {
  return new Response(corps === undefined ? null : JSON.stringify(corps), {
    status,
    headers: corps === undefined ? {} : { 'Content-Type': 'application/json' },
  })
}

/**
 * Remplace fetch : clé « MÉTHODE /chemin » (sans paramètres), ex. « GET /api/auth/me ».
 * Un appel sans gestionnaire répond 404 pour que le test échoue lisiblement.
 */
export function mockFetch(routes: Record<string, Gestionnaire>) {
  const fetchMock = vi.fn(async (entree: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(entree), 'http://localhost')
    const cle = `${(init.method ?? 'GET').toUpperCase()} ${url.pathname}`
    const gestionnaire = routes[cle]
    return gestionnaire ? gestionnaire(init, url) : json(404, { code: 'INTROUVABLE', detail: cle })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
