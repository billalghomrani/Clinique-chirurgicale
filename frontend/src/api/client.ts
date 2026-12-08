/** Erreur renvoyée par l'API (ProblemDetail du serveur) ; {@code code} sert de clé de traduction. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly detail?: string
  readonly champs?: Record<string, string>

  constructor(status: number, code: string, detail?: string, champs?: Record<string, string>) {
    super(detail ?? code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail
    this.champs = champs
  }
}

export type PageResponse<T> = { content: T[]; total: number; page: number; size: number }

export type ApiInit = RequestInit & { json?: unknown }

/** Événement émis quand le serveur répond 401 : la session a expiré. */
export const EVENEMENT_NON_AUTHENTIFIE = 'pharma:non-authentifie'

function lireCookie(nom: string): string | undefined {
  return document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(nom + '='))
    ?.slice(nom.length + 1)
}

async function envoyer(path: string, init: ApiInit, accept: string): Promise<Response> {
  const { json, headers, ...reste } = init
  const entetes = new Headers(headers)
  entetes.set('Accept', accept)
  const methode = (reste.method ?? 'GET').toUpperCase()
  if (methode !== 'GET' && methode !== 'HEAD') {
    const jeton = lireCookie('XSRF-TOKEN')
    if (jeton) entetes.set('X-XSRF-TOKEN', decodeURIComponent(jeton))
  }
  let body = reste.body
  if (json !== undefined) {
    entetes.set('Content-Type', 'application/json')
    body = JSON.stringify(json)
  }
  const reponse = await fetch(path, { ...reste, method: methode, headers: entetes, body, credentials: 'same-origin' })
  if (!reponse.ok) throw await erreur(reponse)
  return reponse
}

const CODE_PAR_STATUT: Record<number, string> = { 401: 'NON_AUTHENTIFIE', 403: 'ACCES_REFUSE' }

async function erreur(reponse: Response): Promise<ApiError> {
  if (reponse.status === 401) window.dispatchEvent(new Event(EVENEMENT_NON_AUTHENTIFIE))
  let probleme: { code?: string; detail?: string; champs?: Record<string, string> } = {}
  try {
    probleme = (await reponse.json()) ?? {}
  } catch {
    // corps vide ou non JSON
  }
  const code = probleme.code ?? CODE_PAR_STATUT[reponse.status] ?? 'INCONNUE'
  return new ApiError(reponse.status, code, probleme.detail, probleme.champs)
}

/** Appel JSON de l'API : cookies de session, jeton CSRF sur les écritures, erreurs en {@link ApiError}. */
export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const reponse = await envoyer(path, init, 'application/json')
  if (reponse.status === 204) return undefined as T
  const texte = await reponse.text()
  return (texte ? JSON.parse(texte) : undefined) as T
}

/** Appel qui renvoie un fichier (PDF des étiquettes…). */
export async function apiBlob(path: string, init: ApiInit = {}): Promise<Blob> {
  const reponse = await envoyer(path, init, 'application/pdf, application/json')
  return reponse.blob()
}

/** Obtient le cookie XSRF-TOKEN avant la première écriture (connexion). */
export async function ensureCsrf(): Promise<void> {
  await apiFetch<void>('/api/auth/csrf')
}
