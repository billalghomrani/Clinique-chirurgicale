import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../api/client'

export type EtablissementDto = {
  nomFr: string
  nomAr: string
  nomCourt: string
  activite: string | null
  adresse: string | null
  telephones: string | null
  email: string | null
  registreCommerce: string | null
  nif: string | null
  nis: string | null
  article: string | null
  rib: string | null
  logoVersion: number
}

export type EtablissementReq = Omit<EtablissementDto, 'logoVersion'>

export const CLE_ETABLISSEMENT = ['etablissement']

/** Identité de l'établissement ; lisible sans connexion (écran de connexion). Change rarement. */
export const useEtablissement = () =>
  useQuery({
    queryKey: CLE_ETABLISSEMENT,
    queryFn: () => apiFetch<EtablissementDto>('/api/etablissement'),
    staleTime: Infinity,
  })

export const modifierEtablissement = (req: EtablissementReq) =>
  apiFetch<EtablissementDto>('/api/etablissement', { method: 'PUT', json: req })

/** Envoie l'image choisie ; le navigateur pose lui-même l'en-tête multipart. */
export function envoyerLogo(fichier: File) {
  const donnees = new FormData()
  donnees.append('fichier', fichier)
  return apiFetch<EtablissementDto>('/api/etablissement/logo', { method: 'PUT', body: donnees })
}

/** Adresse du logo ; la version change à chaque nouveau logo, ce qui évite l'image en cache. */
export const urlLogo = (version: number) => `/api/etablissement/logo?v=${version}`
