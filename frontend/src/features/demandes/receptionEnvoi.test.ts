import { describe, expect, it } from 'vitest'
import type { Decodage } from '../receptions/api'
import { envoi } from '../../test/demandes'
import { appliquerScan, ecarts } from './receptionEnvoi'

const SERINGUE = { id: 3, code: 'P00003', nom: 'Seringue 5 ml', uniteBase: 'pièce', unitesParBoite: 100, prixAchat: 12 }

const code = (d: Partial<Decodage>): Decodage => ({
  type: 'GS1',
  valeurBrute: 'x',
  cleProduit: null,
  produit: null,
  numeroLot: null,
  datePeremption: null,
  numeroSerie: null,
  lotId: null,
  complet: true,
  ...d,
})

describe("réception d'un envoi par scan", () => {
  it("compte une boîte pour l'étiquette interne d'un lot envoyé", () => {
    expect(appliquerScan([envoi()], {}, code({ type: 'INTERNE', lotId: 42 }))).toEqual({ ok: true, recu: { 21: 100 }, ligneEnvoiId: 21, ajoute: 100 })
  })

  it("refuse un lot qui ne fait pas partie de l'envoi", () => {
    expect(appliquerScan([envoi()], {}, code({ produit: SERINGUE, numeroLot: 'X9' }))).toEqual({ ok: false, erreur: 'LOT_HORS_ENVOI' })
    expect(appliquerScan([envoi()], {}, code({ type: 'INTERNE', lotId: 99 }))).toEqual({ ok: false, erreur: 'LOT_HORS_ENVOI' })
  })

  it('reconnaît le lot lu sur un code GS1, sans tenir compte de la casse', () => {
    expect(appliquerScan([envoi()], {}, code({ produit: SERINGUE, numeroLot: ' sr2201 ' }))).toMatchObject({ ok: true, ligneEnvoiId: 21 })
  })

  it('prend le lot le plus proche de la péremption quand le code ne porte pas de lot', () => {
    const lignes = [envoi(), envoi({ id: 22, lotId: 43, numeroLot: 'SR2105', datePeremption: '2027-06-30', quantiteEnvoyee: 100 })]
    expect(appliquerScan(lignes, {}, code({ type: 'SIMPLE', produit: SERINGUE }))).toMatchObject({ ok: true, ligneEnvoiId: 22 })
    expect(appliquerScan(lignes, { 22: 100 }, code({ type: 'SIMPLE', produit: SERINGUE }))).toMatchObject({ ok: true, ligneEnvoiId: 21 })
    expect(appliquerScan(lignes, { 21: 250, 22: 100 }, code({ type: 'SIMPLE', produit: SERINGUE }))).toEqual({ ok: false, erreur: 'ENVOYE_ATTEINT' })
  })

  it("plafonne à ce qui a été envoyé quand il en reste moins d'une boîte", () => {
    const lignes = [envoi({ quantiteEnvoyee: 5, unitesParBoite: 10 })]
    const r = appliquerScan(lignes, {}, code({ type: 'INTERNE', lotId: 42 }))
    expect(r).toMatchObject({ ok: true, ajoute: 5 })
    if (!r.ok) throw new Error('scan refusé')
    expect(appliquerScan(lignes, r.recu, code({ type: 'INTERNE', lotId: 42 }))).toEqual({ ok: false, erreur: 'ENVOYE_ATTEINT' })
  })

  it("distingue un produit absent de l'envoi d'un code inconnu", () => {
    expect(appliquerScan([envoi()], {}, code({ type: 'SIMPLE', produit: { ...SERINGUE, id: 8 } }))).toEqual({ ok: false, erreur: 'PRODUIT_HORS_ENVOI' })
    expect(appliquerScan([envoi()], {}, code({ type: 'SIMPLE' }))).toEqual({ ok: false, erreur: 'CODE_INCONNU' })
  })

  it('calcule les écarts entre envoyé et reçu', () => {
    const e = envoi()
    expect(ecarts([e], { 21: 240 })).toEqual([{ ligne: e, recu: 240, ecart: 10 }])
    expect(ecarts([e], { 21: 250 })).toEqual([])
    expect(ecarts([e], {})).toEqual([{ ligne: e, recu: 0, ecart: 250 }])
  })
})
