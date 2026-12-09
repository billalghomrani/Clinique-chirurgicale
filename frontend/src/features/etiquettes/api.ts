import { apiBlob } from '../../api/client'
import { ouvrirPdf } from '../../api/pdf'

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

/** Génère le PDF des étiquettes et l'ouvre dans un nouvel onglet, d'où il s'imprime. */
export const imprimerEtiquettes = (format: FormatEtiquette, items: EtiquetteItem[]): Promise<void> =>
  ouvrirPdf(() => apiBlob('/api/etiquettes/pdf', { method: 'POST', json: { format, items } }), 'etiquettes.pdf')
