import { describe, expect, it } from 'vitest'
import type { ProduitResume } from '../produits/api'
import type { Decodage } from './api'
import { ETAT_INITIAL, lignesReducer, reprendreLignes, validerLignes, type EtatLignes, type LigneBrouillon } from './lignesReception'

const COMPRESSE: ProduitResume = { id: 1, code: 'P00001', nom: 'Compresse', uniteBase: 'pièce', unitesParBoite: 100, prixAchat: 12 }

const decodage = (champs: Partial<Decodage>): Decodage => ({
  type: 'GS1',
  valeurBrute: '0104006381333931',
  cleProduit: '04006381333931',
  produit: COMPRESSE,
  numeroLot: null,
  datePeremption: null,
  numeroSerie: null,
  lotId: null,
  complet: false,
  ...champs,
})

const scanner = (etat: EtatLignes, ...decodages: Decodage[]) =>
  decodages.reduce((e, d) => lignesReducer(e, { type: 'scan', decodage: d }), etat)

describe('lignesReducer', () => {
  it('cumule deux scans GS1 du même lot sur une seule ligne', () => {
    const gs1 = decodage({ numeroLot: 'ABC123', datePeremption: '2027-12-31', complet: true })

    const etat = scanner(ETAT_INITIAL, gs1, gs1)

    expect(etat.lignes).toHaveLength(1)
    expect(etat.lignes[0]).toMatchObject({
      quantite: 2,
      mode: 'BOITE',
      numeroLot: 'ABC123',
      datePeremption: '2027-12-31',
      prixUnitaire: '1200.00',
      codeSource: 'GS1_AVEC_LOT',
    })
    expect(etat.active).toBe(etat.lignes[0].cle)
  })

  it('reconnaît le même lot écrit autrement (casse, espaces)', () => {
    const etat = scanner(
      ETAT_INITIAL,
      decodage({ numeroLot: 'ABC123', datePeremption: '2027-12-31' }),
      decodage({ numeroLot: 'abc123 ', datePeremption: '2027-12-31' }),
    )

    expect(etat.lignes).toHaveLength(1)
    expect(etat.lignes[0].quantite).toBe(2)
  })

  it('reconnaît un lot saisi à la main quand la boîte suivante le porte dans son code', () => {
    const avecLigne = scanner(ETAT_INITIAL, decodage({ type: 'SIMPLE' }))
    const saisi = lignesReducer(avecLigne, { type: 'modifier', cle: avecLigne.lignes[0].cle, champs: { numeroLot: 'abc123 ' } })

    const etat = scanner(saisi, decodage({ numeroLot: 'ABC123', datePeremption: '2027-12-31' }))

    expect(etat.lignes).toHaveLength(1)
    expect(etat.lignes[0].quantite).toBe(2)
  })

  it('complète la ligne active avec le code HIBC secondaire', () => {
    const etat = scanner(
      ETAT_INITIAL,
      decodage({ type: 'SIMPLE' }),
      decodage({ type: 'HIBC_SECONDAIRE', produit: null, cleProduit: null, numeroLot: 'LOT2024A', datePeremption: '2027-12-31' }),
    )

    expect(etat.lignes).toHaveLength(1)
    expect(etat.lignes[0]).toMatchObject({ numeroLot: 'LOT2024A', datePeremption: '2027-12-31', codeSource: 'HIBC_AVEC_LOT' })
    expect(etat.avertissement).toBeNull()
  })

  it('signale un code secondaire sans ligne à compléter', () => {
    const etat = scanner(
      ETAT_INITIAL,
      decodage({ numeroLot: 'ABC123', datePeremption: '2027-12-31' }),
      decodage({ type: 'HIBC_SECONDAIRE', produit: null, cleProduit: null, numeroLot: 'LOT2024A', datePeremption: '2027-12-31' }),
    )

    expect(etat.avertissement).toBe('SECONDAIRE_SANS_LIGNE')
    expect(etat.lignes[0].numeroLot).toBe('ABC123')
  })

  it('demande de résoudre un code inconnu sans ajouter de ligne', () => {
    const inconnu = decodage({ type: 'SIMPLE', produit: null })

    const etat = scanner(ETAT_INITIAL, inconnu)

    expect(etat.aResoudre).toEqual(inconnu)
    expect(etat.lignes).toHaveLength(0)
    expect(lignesReducer(etat, { type: 'resolu' }).aResoudre).toBeNull()
  })

  it('signale un code illisible, puis efface l’avertissement à l’action suivante', () => {
    const etat = scanner(ETAT_INITIAL, decodage({ type: 'INVALIDE', produit: null, cleProduit: null }))

    expect(etat.avertissement).toBe('CODE_INVALIDE')
    expect(scanner(etat, decodage({ type: 'SIMPLE' })).avertissement).toBeNull()
  })

  it('ajoute un article sans code-barres', () => {
    const etat = lignesReducer(ETAT_INITIAL, { type: 'ajouterProduit', produit: COMPRESSE })

    expect(etat.lignes[0]).toMatchObject({ produit: COMPRESSE, numeroLot: '', codeSource: 'SANS_CODE', quantite: 1 })
  })
})

describe("reprise d'une réception en cours", () => {
  it('donne de nouvelles clés aux lignes reprises, distinctes de celles créées ensuite', () => {
    const avant = scanner(ETAT_INITIAL, decodage({ numeroLot: 'ABC123', datePeremption: '2027-12-31' }))
    const { cle, ...contenu } = avant.lignes[0]

    const repris = reprendreLignes(avant.lignes)
    const suite = scanner(repris, decodage({ produit: { ...COMPRESSE, id: 2 }, numeroLot: 'X1', datePeremption: '2027-12-31' }))

    expect(repris.lignes[0]).toMatchObject(contenu)
    expect(repris.lignes[0].cle).not.toBe(cle)
    expect(repris.active).toBeNull()
    expect(new Set(suite.lignes.map((l) => l.cle)).size).toBe(2)
  })

  it("vider repart d'une réception sans ligne", () => {
    const etat = scanner(ETAT_INITIAL, decodage({ numeroLot: 'ABC123', datePeremption: '2027-12-31' }))

    expect(lignesReducer(etat, { type: 'vider' })).toEqual(ETAT_INITIAL)
  })
})

describe('validerLignes', () => {
  const ligne = (champs: Partial<LigneBrouillon>): LigneBrouillon => ({
    cle: 'a',
    produit: COMPRESSE,
    numeroLot: 'AB1',
    datePeremption: '2027-01-31',
    mode: 'BOITE',
    quantite: 1,
    prixUnitaire: '1200.00',
    codeSource: 'CODE_FIXE',
    ...champs,
  })

  it('refuse un produit périmé', () => {
    expect(validerLignes([ligne({ datePeremption: '2026-12-07' })], '2026-12-08').a).toContain('erreurs.PRODUIT_PERIME')
  })

  it('accepte un produit qui périme aujourd’hui', () => {
    expect(validerLignes([ligne({ datePeremption: '2026-12-08' })], '2026-12-08')).toEqual({})
  })

  it('signale les deux lignes d’un même lot', () => {
    const erreurs = validerLignes([ligne({ cle: 'a', numeroLot: 'AB1' }), ligne({ cle: 'b', numeroLot: 'ab1 ' })], '2026-12-08')

    expect(erreurs.a).toContain('erreurs.LIGNES_EN_DOUBLE')
    expect(erreurs.b).toContain('erreurs.LIGNES_EN_DOUBLE')
  })

  it('exige lot, péremption, quantité entière et prix', () => {
    const erreurs = validerLignes([ligne({ numeroLot: ' ', datePeremption: '', quantite: 0, prixUnitaire: 'abc' })], '2026-12-08')

    expect(erreurs.a).toEqual([
      'reception.erreurs.lotRequis',
      'reception.erreurs.peremptionRequise',
      'reception.erreurs.quantite',
      'reception.erreurs.prix',
    ])
  })
})
