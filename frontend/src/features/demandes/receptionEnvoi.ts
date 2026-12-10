import type { Decodage } from '../receptions/api'
import type { LigneEnvoiDto } from './api'

/** Quantité comptée par lot envoyé (identifiant de la ligne d'envoi) ; une ligne absente n'a rien reçu. */
export type Recu = Record<number, number>

export type ErreurReception = 'LOT_HORS_ENVOI' | 'PRODUIT_HORS_ENVOI' | 'ENVOYE_ATTEINT' | 'CODE_INCONNU'

export type ResultatReception = { ok: true; recu: Recu; ligneEnvoiId: number; ajoute: number } | { ok: false; erreur: ErreurReception }

const reste = (l: LigneEnvoiDto, recu: Recu) => l.quantiteEnvoyee - (recu[l.id] ?? 0)
const normaliser = (lot: string) => lot.trim().toUpperCase()

/** Ligne de l'envoi qui correspond au code lu, ou la raison pour laquelle aucune ne correspond. */
function ligneDuCode(lignes: LigneEnvoiDto[], recu: Recu, d: Decodage): LigneEnvoiDto | ErreurReception {
  const premiereAvecReste = (candidates: LigneEnvoiDto[]) => candidates.find((l) => reste(l, recu) > 0) ?? candidates[0]
  if (d.lotId !== null) {
    const parLot = lignes.filter((l) => l.lotId === d.lotId)
    return parLot.length > 0 ? premiereAvecReste(parLot) : 'LOT_HORS_ENVOI'
  }
  if (!d.produit) return 'CODE_INCONNU'
  const produitId = d.produit.id
  const duProduit = lignes.filter((l) => l.produitId === produitId)
  if (d.numeroLot) {
    const parNumero = duProduit.filter((l) => normaliser(l.numeroLot) === normaliser(d.numeroLot ?? ''))
    return parNumero.length > 0 ? premiereAvecReste(parNumero) : 'LOT_HORS_ENVOI'
  }
  if (duProduit.length === 0) return 'PRODUIT_HORS_ENVOI'
  const ouverts = duProduit.filter((l) => reste(l, recu) > 0).sort((a, b) => a.datePeremption.localeCompare(b.datePeremption))
  return ouverts[0] ?? 'ENVOYE_ATTEINT'
}

/** Compte une boîte du lot lu, sans dépasser ce qui a été envoyé. */
export function appliquerScan(lignes: LigneEnvoiDto[], recu: Recu, d: Decodage): ResultatReception {
  const ligne = ligneDuCode(lignes, recu, d)
  if (typeof ligne === 'string') return { ok: false, erreur: ligne }
  const ajoute = Math.min(Math.max(ligne.unitesParBoite, 1), reste(ligne, recu))
  if (ajoute <= 0) return { ok: false, erreur: 'ENVOYE_ATTEINT' }
  return { ok: true, recu: { ...recu, [ligne.id]: (recu[ligne.id] ?? 0) + ajoute }, ligneEnvoiId: ligne.id, ajoute }
}

/** Lots reçus en moins de ce qui a été envoyé. */
export function ecarts(lignes: LigneEnvoiDto[], recu: Recu): { ligne: LigneEnvoiDto; recu: number; ecart: number }[] {
  return lignes
    .map((ligne) => ({ ligne, recu: recu[ligne.id] ?? 0 }))
    .filter((e) => e.recu < e.ligne.quantiteEnvoyee)
    .map((e) => ({ ...e, ecart: e.ligne.quantiteEnvoyee - e.recu }))
}
