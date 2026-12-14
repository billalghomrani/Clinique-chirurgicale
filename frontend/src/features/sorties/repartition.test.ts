import { describe, expect, it } from 'vitest'
import type { LotEmplacementDto } from '../ma-pharmacie/api'
import type { Decodage } from '../receptions/api'
import { aRemettre, disponible, erreurRemise, inutilisable, nouvelleLigne, repartir, scanner, type LigneSortieSaisie } from './repartition'

const AUJ = '2026-12-08'

const lot = (p: Partial<LotEmplacementDto>): LotEmplacementDto => ({
  produitId: 1,
  produitCode: 'P00001',
  produitNom: 'Seringue 5 ml',
  uniteBase: 'pièce',
  unitesParBoite: 100,
  lotId: 1,
  numeroLot: 'L1',
  datePeremption: '2027-06-30',
  quantite: 10,
  formeDosage: null,
  bloque: false,
  ...p,
})

const STOCK = [
  lot({ lotId: 2, numeroLot: 'LOIN', datePeremption: '2028-01-31', quantite: 10 }),
  lot({ lotId: 1, numeroLot: 'PROCHE', datePeremption: '2027-03-31', quantite: 4 }),
  lot({ lotId: 3, numeroLot: 'PERIME', datePeremption: '2026-12-01', quantite: 7 }),
  lot({ lotId: 4, numeroLot: 'BLOQUE', datePeremption: '2027-01-31', quantite: 5, bloque: true }),
]

const decodage = (p: Partial<Decodage>): Decodage => ({
  type: 'GS1',
  valeurBrute: 'x',
  cleProduit: null,
  produit: { id: 1, code: 'P00001', nom: 'Seringue 5 ml' } as Decodage['produit'],
  numeroLot: null,
  datePeremption: null,
  numeroSerie: null,
  lotId: null,
  complet: true,
  ...p,
})

const ligne = (p: Partial<LigneSortieSaisie> = {}): LigneSortieSaisie => ({ ...nouvelleLigne(STOCK[0]), ...p })

describe('répartition des lots', () => {
  it('ne compte ni les lots périmés ni les lots bloqués', () => {
    expect(disponible(STOCK, 1, AUJ)).toBe(14)
    expect(inutilisable(STOCK, 1, AUJ)).toEqual({ perime: 7, bloque: 5 })
  })

  it('premier périmé, premier sorti', () => {
    expect(repartir(ligne({ demandee: 6 }), STOCK, AUJ)).toEqual([
      { lotId: 1, numeroLot: 'PROCHE', datePeremption: '2027-03-31', quantite: 4 },
      { lotId: 2, numeroLot: 'LOIN', datePeremption: '2028-01-31', quantite: 2 },
    ])
  })

  it('remet tout le stock quand la demande le dépasse, et signale le dépassement choisi', () => {
    const l = ligne({ demandee: 30 })
    expect(aRemettre(l, 14)).toBe(14)
    expect(erreurRemise(l, 14)).toBeNull()
    expect(erreurRemise({ ...l, remise: 20 }, 14)).toBe('DEPASSE_STOCK')
    expect(erreurRemise(ligne({ demandee: 2, remise: 3 }), 14)).toBe('DEPASSE_DEMANDE')
  })

  it('les unités d’un lot scanné passent avant la règle FEFO', () => {
    expect(repartir(ligne({ demandee: 3, imposes: { 2: 2 } }), STOCK, AUJ)).toEqual([
      { lotId: 1, numeroLot: 'PROCHE', datePeremption: '2027-03-31', quantite: 1 },
      { lotId: 2, numeroLot: 'LOIN', datePeremption: '2028-01-31', quantite: 2 },
    ])
  })
})

describe('scan', () => {
  it('ajoute une unité du produit, puis une autre', () => {
    const r1 = scanner([], STOCK, decodage({}), AUJ)
    expect(r1.ok && r1.lignes[0]).toMatchObject({ produitId: 1, demandee: 1, remise: null })
    const r2 = r1.ok ? scanner(r1.lignes, STOCK, decodage({}), AUJ) : r1
    expect(r2.ok && r2.lignes[0].demandee).toBe(2)
  })

  it('un lot scanné est retenu', () => {
    const r = scanner([], STOCK, decodage({ numeroLot: 'LOIN' }), AUJ)
    expect(r).toMatchObject({ ok: true, numeroLot: 'LOIN' })
    expect(r.ok && repartir(r.lignes[0], STOCK, AUJ)).toEqual([
      { lotId: 2, numeroLot: 'LOIN', datePeremption: '2028-01-31', quantite: 1 },
    ])
  })

  it('refuse un lot périmé ou bloqué, un produit absent et un stock épuisé', () => {
    expect(scanner([], STOCK, decodage({ numeroLot: 'PERIME' }), AUJ)).toMatchObject({ ok: false, erreur: 'LOT_PERIME' })
    expect(scanner([], STOCK, decodage({ lotId: 4 }), AUJ)).toMatchObject({ ok: false, erreur: 'LOT_BLOQUE' })
    expect(scanner([], STOCK, decodage({ numeroLot: 'AUTRE', datePeremption: '2026-11-30' }), AUJ)).toMatchObject({
      ok: false,
      erreur: 'LOT_PERIME',
    })
    expect(scanner([], STOCK, decodage({ numeroLot: 'AUTRE' }), AUJ)).toMatchObject({ ok: false, erreur: 'LOT_ABSENT' })
    expect(scanner([], STOCK, decodage({ produit: { id: 9, code: 'X', nom: 'X' } as Decodage['produit'] }), AUJ)).toMatchObject({
      ok: false,
      erreur: 'PAS_EN_STOCK',
    })
    expect(scanner([], STOCK, decodage({ produit: null }), AUJ)).toMatchObject({ ok: false, erreur: 'INCONNU' })
    expect(scanner([ligne({ demandee: 14 })], STOCK, decodage({}), AUJ)).toMatchObject({ ok: false, erreur: 'EPUISE' })
  })
})
