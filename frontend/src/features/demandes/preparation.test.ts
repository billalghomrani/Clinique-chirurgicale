import { describe, expect, it } from 'vitest'
import { ajouterScan, lotFefo, prepare, type LignePreparable, type LotCentral, type Preparation } from './preparation'

const LIGNES: LignePreparable[] = [{ id: 11, produitId: 3, accordee: 250, unitesParBoite: 100 }]
const L1: LotCentral = { produitId: 3, lotId: 41, numeroLot: 'L1', datePeremption: '2027-03-31', quantite: 1000 }
const L2: LotCentral = { produitId: 3, lotId: 42, numeroLot: 'L2', datePeremption: '2027-06-30', quantite: 1000 }
const AUTRE: LotCentral = { produitId: 8, lotId: 80, numeroLot: 'A1', datePeremption: '2026-12-31', quantite: 50 }

const deja = (lot: LotCentral, quantite: number): Preparation => ({
  11: [{ lotId: lot.lotId, numeroLot: lot.numeroLot, datePeremption: lot.datePeremption, quantite }],
})

describe('préparation par scan', () => {
  it('ajoute une boîte par scan', () => {
    const r = ajouterScan({}, LIGNES, 3, 41, [L1, L2])
    expect(r).toMatchObject({ ok: true, ligneId: 11, ajoute: 100, horsFefo: false })
    if (r.ok) expect(prepare(r.preparation, 11)).toBe(100)
  })

  it('plafonne le dernier scan au reste accordé', () => {
    expect(ajouterScan(deja(L1, 200), LIGNES, 3, 41, [L1, L2])).toMatchObject({ ok: true, ajoute: 50 })
  })

  it("refuse le scan quand l'accordé est atteint", () => {
    expect(ajouterScan(deja(L1, 250), LIGNES, 3, 41, [L1, L2])).toEqual({ ok: false, erreur: 'ACCORDE_ATTEINT' })
  })

  it('plafonne au stock du lot, puis le signale épuisé', () => {
    const petit = { ...L1, quantite: 30 }
    const r = ajouterScan({}, LIGNES, 3, 41, [petit, L2])
    expect(r).toMatchObject({ ok: true, ajoute: 30 })
    if (!r.ok) throw new Error('scan refusé')
    expect(ajouterScan(r.preparation, LIGNES, 3, 41, [petit, L2])).toEqual({ ok: false, erreur: 'LOT_EPUISE' })
  })

  it('prend le lot le plus proche de la péremption quand le code ne porte pas de lot', () => {
    const l1Epuise = { ...L1, quantite: 100 }
    expect(lotFefo([L2, l1Epuise], deja(l1Epuise, 100))).toEqual(L2)
    const r = ajouterScan(deja(l1Epuise, 100), LIGNES, 3, null, [AUTRE, L2, l1Epuise])
    expect(r).toMatchObject({ ok: true, ajoute: 100, horsFefo: false })
    if (r.ok) expect(r.preparation[11].map((l) => [l.lotId, l.quantite])).toEqual([
      [41, 100],
      [42, 100],
    ])
  })

  it("signale un lot qui n'est pas le plus proche de la péremption, sans bloquer", () => {
    expect(ajouterScan({}, LIGNES, 3, 42, [L1, L2])).toMatchObject({ ok: true, ajoute: 100, horsFefo: true })
    expect(ajouterScan({}, LIGNES, 3, 41, [L1, L2])).toMatchObject({ ok: true, horsFefo: false })
  })

  it('refuse un produit absent de la demande', () => {
    expect(ajouterScan({}, LIGNES, 8, 80, [L1, AUTRE])).toEqual({ ok: false, erreur: 'HORS_DEMANDE' })
    expect(ajouterScan({}, [{ ...LIGNES[0], accordee: 0 }], 3, 41, [L1])).toEqual({ ok: false, erreur: 'HORS_DEMANDE' })
  })

  it("refuse un lot que la pharmacie centrale n'a pas", () => {
    expect(ajouterScan({}, LIGNES, 3, 99, [L1, L2])).toEqual({ ok: false, erreur: 'LOT_INDISPONIBLE' })
  })
})
