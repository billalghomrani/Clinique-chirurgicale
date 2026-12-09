import { describe, expect, it } from 'vitest'
import type { LigneBonDto } from '../achats/api'
import { comparerAuBon } from './comparaisonBon'
import type { LigneBrouillon } from './lignesReception'

const produit = (id: number, unitesParBoite = 10) => ({
  id,
  code: `P0000${id}`,
  nom: `Produit ${id}`,
  uniteBase: 'pièce',
  unitesParBoite,
  prixAchat: 1,
})

const ligneBon = (produitId: number, quantiteUnites: number, recuUnites: number): LigneBonDto => ({
  id: produitId * 10,
  produitId,
  produitCode: `P0000${produitId}`,
  produitNom: `Produit ${produitId}`,
  formeDosage: null,
  uniteBase: 'pièce',
  unitesParBoite: 10,
  mode: 'BOITE',
  quantite: quantiteUnites / 10,
  quantiteUnites,
  recuUnites,
  resteUnites: Math.max(0, quantiteUnites - recuUnites),
})

const ligneReception = (produitId: number, mode: 'BOITE' | 'UNITE', quantite: number, cle = `l${produitId}${mode}`): LigneBrouillon => ({
  cle,
  produit: produit(produitId),
  numeroLot: 'L1',
  datePeremption: '2028-01-31',
  mode,
  quantite,
  prixUnitaire: '1',
  codeSource: 'SANS_CODE',
})

describe('comparerAuBon', () => {
  it('compte le reçu maintenant en unités et signale le dépassement du reste', () => {
    const { lignes } = comparerAuBon([ligneBon(1, 100, 40)], [ligneReception(1, 'BOITE', 7)])
    expect(lignes[0]).toMatchObject({ produitId: 1, commande: 100, dejaRecu: 40, maintenant: 70, reste: 0, depasse: true })
  })

  it('additionne les lots et les unités d’un même produit sans dépasser', () => {
    const { lignes } = comparerAuBon(
      [ligneBon(1, 100, 0)],
      [ligneReception(1, 'BOITE', 3, 'a'), ligneReception(1, 'UNITE', 5, 'b'), ligneReception(1, 'BOITE', Number.NaN, 'c')],
    )
    expect(lignes[0]).toMatchObject({ maintenant: 35, reste: 65, depasse: false })
  })

  it('liste les produits reçus absents du bon', () => {
    const { horsBon, lignes } = comparerAuBon([ligneBon(1, 100, 0)], [ligneReception(2, 'BOITE', 1)])
    expect([...horsBon]).toEqual([2])
    expect(lignes[0]).toMatchObject({ maintenant: 0, reste: 100 })
  })
})
