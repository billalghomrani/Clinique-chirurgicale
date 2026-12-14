import { describe, expect, it } from 'vitest'
import type { LotEmplacementDto } from '../ma-pharmacie/api'
import type { Decodage } from '../receptions/api'
import { ajouterLot, erreurLigne, lotDuCode, motifSuggere } from './saisie'

const lot = (x: Partial<LotEmplacementDto>): LotEmplacementDto => ({
  produitId: 1,
  produitCode: 'P00001',
  produitNom: 'Compresse',
  uniteBase: 'unité',
  unitesParBoite: 10,
  lotId: 10,
  numeroLot: 'L-A',
  datePeremption: '2027-06-30',
  quantite: 5,
  formeDosage: null,
  bloque: false,
  ...x,
})

const code = (x: Partial<Decodage>): Decodage => ({
  type: 'GS1',
  valeurBrute: 'x',
  cleProduit: null,
  produit: { id: 1, code: 'P00001', nom: 'Compresse' } as Decodage['produit'],
  numeroLot: null,
  datePeremption: null,
  numeroSerie: null,
  lotId: null,
  complet: false,
  ...x,
})

const libelle = (m: string) => `motif:${m}`
const AUJ = '2026-12-14'

describe('retour vers la centrale', () => {
  it('propose un lot périmé ou bloqué en entier, avec sa raison', () => {
    expect(motifSuggere(lot({ datePeremption: '2026-12-01' }), AUJ)).toBe('perime')
    expect(motifSuggere(lot({ bloque: true }), AUJ)).toBe('rappel')
    expect(ajouterLot([], lot({ datePeremption: '2026-12-01' }), AUJ, libelle)).toEqual([
      { lotId: 10, quantite: 5, etat: 'INTACT', motif: 'motif:perime' },
    ])
    expect(ajouterLot([], lot({}), AUJ, libelle)).toEqual([{ lotId: 10, quantite: 1, etat: 'INTACT', motif: '' }])
  })

  it("ajoute une unité au lot déjà présent, sans dépasser le stock", () => {
    const une = ajouterLot([], lot({ quantite: 2 }), AUJ, libelle)!
    const deux = ajouterLot(une, lot({ quantite: 2 }), AUJ, libelle)!
    expect(deux[0].quantite).toBe(2)
    expect(ajouterLot(deux, lot({ quantite: 2 }), AUJ, libelle)).toBeNull()
  })

  it('vérifie quantité et motif', () => {
    expect(erreurLigne({ lotId: 1, quantite: Number.NaN, etat: 'INTACT', motif: 'x' }, 5)).toBe('QUANTITE')
    expect(erreurLigne({ lotId: 1, quantite: 6, etat: 'INTACT', motif: 'x' }, 5)).toBe('DEPASSE_STOCK')
    expect(erreurLigne({ lotId: 1, quantite: 5, etat: 'OUVERT', motif: '  ' }, 5)).toBe('MOTIF')
    expect(erreurLigne({ lotId: 1, quantite: 5, etat: 'OUVERT', motif: 'Ouvert' }, 5)).toBeNull()
  })

  it('retrouve le lot scanné', () => {
    const stock = [lot({}), lot({ lotId: 11, numeroLot: 'L-B' })]
    expect(lotDuCode(stock, code({ numeroLot: 'L-B' }))).toMatchObject({ ok: true, lot: { lotId: 11 } })
    expect(lotDuCode(stock, code({ lotId: 10 }))).toMatchObject({ ok: true, lot: { lotId: 10 } })
    expect(lotDuCode(stock, code({}))).toMatchObject({ ok: false, erreur: 'PLUSIEURS_LOTS' })
    expect(lotDuCode([lot({})], code({}))).toMatchObject({ ok: true })
    expect(lotDuCode(stock, code({ numeroLot: 'L-Z' }))).toMatchObject({ ok: false, erreur: 'LOT_ABSENT' })
    expect(lotDuCode(stock, code({ produit: null }))).toMatchObject({ ok: false, erreur: 'INCONNU' })
    expect(lotDuCode([], code({}))).toMatchObject({ ok: false, erreur: 'PAS_EN_STOCK' })
  })
})
