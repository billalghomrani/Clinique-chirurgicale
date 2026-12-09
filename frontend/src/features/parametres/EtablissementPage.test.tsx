import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { json, mockFetch } from '../../test/fetchMock'
import { appels, rendre } from '../../test/rendu'
import EtablissementPage from './EtablissementPage'

const ETABLISSEMENT = {
  nomFr: 'Etablissement Hospitalier Rose des Sables',
  nomAr: 'المؤسسة الاستشفائية وردة الرمال',
  nomCourt: 'Rose des Sables',
  activite: 'Médico-Chirurgicale – Gynéco-Obstétrique',
  adresse: 'Cité El Wiam, Laghouat',
  telephones: '029 00 00 00',
  email: 'contact@exemple.dz',
  registreCommerce: '19/B/0923824-00/03',
  nif: '001903092382429',
  nis: '001903019002750',
  article: '03011261291',
  rib: '00100301030000110903',
  logoVersion: 2,
}

describe('EtablissementPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('enregistre les informations modifiées, les autres champs inchangés', async () => {
    const fetchMock = mockFetch({
      'GET /api/etablissement': () => json(200, ETABLISSEMENT),
      'PUT /api/etablissement': (init) => json(200, { ...JSON.parse(String(init.body)), logoVersion: 2 }),
    })
    rendre(<EtablissementPage />, { role: 'ADMIN' })
    const user = userEvent.setup()
    const adresse = await screen.findByLabelText('Adresse')
    expect(screen.getByLabelText(/^Nom en arabe/)).toHaveAttribute('dir', 'rtl')
    await user.clear(adresse)
    await user.type(adresse, 'Route de Ghardaïa, Laghouat')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(appels(fetchMock, 'PUT', '/api/etablissement')).toHaveLength(1))
    const corps = JSON.parse(String((appels(fetchMock, 'PUT', '/api/etablissement')[0][1] as RequestInit).body))
    const { logoVersion: _ignore, ...attendu } = ETABLISSEMENT
    expect(corps).toEqual({ ...attendu, adresse: 'Route de Ghardaïa, Laghouat' })
    expect(await screen.findByText('Enregistré.')).toBeInTheDocument()
  })

  it('envoie le logo choisi dans un FormData « fichier »', async () => {
    const fetchMock = mockFetch({
      'GET /api/etablissement': () => json(200, ETABLISSEMENT),
      'PUT /api/etablissement/logo': () => json(200, { ...ETABLISSEMENT, logoVersion: 3 }),
    })
    rendre(<EtablissementPage />, { role: 'ADMIN' })
    const user = userEvent.setup()
    const fichier = new File(['png'], 'logo.png', { type: 'image/png' })
    await user.upload(await screen.findByLabelText('Choisir un nouveau logo'), fichier)

    await waitFor(() => expect(appels(fetchMock, 'PUT', '/api/etablissement/logo')).toHaveLength(1))
    const init = appels(fetchMock, 'PUT', '/api/etablissement/logo')[0][1] as RequestInit
    expect(init.body).toBeInstanceOf(FormData)
    expect((init.body as FormData).get('fichier')).toBe(fichier)
    expect(new Headers(init.headers).get('Content-Type')).toBeNull()
    expect(await screen.findByText('Logo mis à jour.')).toBeInTheDocument()
  })
})
