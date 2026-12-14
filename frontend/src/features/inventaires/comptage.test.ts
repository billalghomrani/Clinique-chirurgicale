import { describe, expect, it } from 'vitest'
import type { Decodage } from '../receptions/api'
import type { LigneInventaireDto } from './api'
import { filtrerLignes, lireQuantite, lotLu, quantiteParLecture } from './comptage'

const ligne = (x: Partial<LigneInventaireDto>): LigneInventaireDto => ({
  id: 1,
  produitId: 3,
  produitCode: 'P00003',
  produitNom: 'Seringue 5 ml',
  formeDosage: null,
  uniteBase: 'pièce',
  unitesParBoite: 100,
  lotId: 2,
  lotNumero: 'L-A',
  datePeremption: '2031-01-31',
  perime: false,
  bloque: false,
  quantiteTheorique: 10,
  quantiteComptee: null,
  ecart: null,
  valeurEcart: null,
  motifEcart: null,
  comptePar: null,
  compteLe: null,
  stockActuel: 10,
  quantiteAvant: null,
  quantiteApres: null,
  ...x,
})

const code = (x: Partial<Decodage>): Decodage => ({
  type: 'GS1',
  valeurBrute: 'x',
  cleProduit: null,
  produit: { id: 3, code: 'P00003', nom: 'Seringue 5 ml', uniteBase: 'pièce', unitesParBoite: 100, prixAchat: 0.2 },
  numeroLot: null,
  datePeremption: null,
  numeroSerie: null,
  lotId: null,
  complet: false,
  ...x,
})

describe('lotLu', () => {
  const lignes = [ligne({}), ligne({ id: 2, lotId: 5, lotNumero: 'L-B' })]

  it('prend le lot du code, même hors inventaire', () => {
    expect(lotLu(lignes, code({ lotId: 9, numeroLot: 'L-Z' }))).toMatchObject({ ok: true, lotId: 9, numeroLot: 'L-Z' })
    expect(lotLu(lignes, code({ lotId: 5 }))).toMatchObject({ ok: true, lotId: 5, numeroLot: 'L-B', unitesParBoite: 100 })
  })

  it('refuse un code inconnu, un lot absent du système ou un produit à plusieurs lots', () => {
    expect(lotLu(lignes, code({ produit: null }))).toEqual({ ok: false, erreur: 'INCONNU' })
    expect(lotLu(lignes, code({ numeroLot: 'NOUVEAU' }))).toMatchObject({ ok: false, erreur: 'LOT_INCONNU', lot: 'NOUVEAU' })
    expect(lotLu(lignes, code({}))).toMatchObject({ ok: false, erreur: 'PLUSIEURS_LOTS' })
    expect(lotLu([], code({}))).toMatchObject({ ok: false, erreur: 'PRODUIT_ABSENT' })
    expect(lotLu([ligne({})], code({}))).toMatchObject({ ok: true, lotId: 2 })
  })
})

describe('comptage', () => {
  it('compte une unité ou une boîte par lecture', () => {
    expect(quantiteParLecture('UNITE', 100)).toBe(1)
    expect(quantiteParLecture('BOITE', 100)).toBe(100)
    expect(quantiteParLecture('BOITE', null)).toBe(1)
  })

  it('filtre les lignes à compter, avec écart ou sans raison', () => {
    const lignes = [
      ligne({ id: 1 }),
      ligne({ id: 2, quantiteComptee: 8, ecart: -2 }),
      ligne({ id: 3, quantiteComptee: 8, ecart: -2, motifEcart: 'Casse', produitNom: 'Compresse' }),
      ligne({ id: 4, quantiteComptee: 10, ecart: 0 }),
    ]
    expect(filtrerLignes(lignes, 'A_COMPTER', '').map((l) => l.id)).toEqual([1])
    expect(filtrerLignes(lignes, 'ECARTS', '').map((l) => l.id)).toEqual([2, 3])
    expect(filtrerLignes(lignes, 'SANS_RAISON', '').map((l) => l.id)).toEqual([2])
    expect(filtrerLignes(lignes, 'TOUS', 'compr').map((l) => l.id)).toEqual([3])
  })

  it('lit une quantité saisie', () => {
    expect(lireQuantite(' ')).toEqual({ valide: true, valeur: null })
    expect(lireQuantite('0')).toEqual({ valide: true, valeur: 0 })
    expect(lireQuantite('12')).toEqual({ valide: true, valeur: 12 })
    expect(lireQuantite('-1')).toEqual({ valide: false })
    expect(lireQuantite('1,5')).toEqual({ valide: false })
  })
})
