import { apiBlob } from '../../api/client'

export type FormatEtiquette = 'THERMIQUE' | 'A4'
export type EtiquetteItem = { lotId: number; nombre: number }

/** Lot proposé à l'impression : nombre d'étiquettes par défaut, cochée si l'étiquette est nécessaire. */
export type LigneEtiquette = {
  cle: string
  lotId: number
  produitNom: string
  numeroLot: string
  datePeremption: string
  nombre: number
  requise: boolean
}

/**
 * Génère le PDF des étiquettes et l'ouvre dans un nouvel onglet, d'où il s'imprime.
 * L'onglet est ouvert avant l'appel réseau, tant que le clic de l'utilisateur l'autorise ;
 * si le navigateur le bloque, le PDF est téléchargé à la place.
 */
export async function imprimerEtiquettes(format: FormatEtiquette, items: EtiquetteItem[]): Promise<void> {
  const onglet = window.open('', '_blank')
  try {
    const pdf = await apiBlob('/api/etiquettes/pdf', { method: 'POST', json: { format, items } })
    const url = URL.createObjectURL(pdf)
    if (onglet) {
      onglet.location.href = url
    } else {
      const lien = document.createElement('a')
      lien.href = url
      lien.download = 'etiquettes.pdf'
      lien.click()
    }
    // L'onglet a chargé le PDF ; l'adresse temporaire peut être libérée plus tard.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    onglet?.close()
    throw e
  }
}
