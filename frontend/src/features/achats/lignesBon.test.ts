import { describe, expect, it } from 'vitest'
import { ETAT_INITIAL_BON, lignesBonReducer } from './lignesBon'

const COMPRESSE = { id: 1, code: 'P-001', nom: 'Compresse stérile', uniteBase: 'pièce', unitesParBoite: 10, prixAchat: 5 }
const BANDE = { id: 2, code: 'P-002', nom: 'Bande Velpeau', uniteBase: 'pièce', unitesParBoite: 5, prixAchat: 2 }

describe('lignesBonReducer', () => {
  it('ajouter deux fois le même produit fusionne en une ligne', () => {
    let etat = lignesBonReducer(ETAT_INITIAL_BON, { type: 'ajouter', produit: COMPRESSE })
    etat = lignesBonReducer(etat, { type: 'ajouter', produit: BANDE })
    etat = lignesBonReducer(etat, { type: 'ajouter', produit: COMPRESSE })
    expect(etat.lignes).toHaveLength(2)
    expect(etat.lignes[0]).toMatchObject({ produit: { id: 1 }, quantite: 2 })
    expect(etat.active).toBe(1)
  })

  it('une nouvelle ligne est en boîtes, quantité 1', () => {
    const etat = lignesBonReducer(ETAT_INITIAL_BON, { type: 'ajouter', produit: BANDE })
    expect(etat.lignes).toEqual([{ produit: BANDE, mode: 'BOITE', quantite: 1 }])
    expect(etat.active).toBe(2)
  })

  it('modifie puis retire une ligne', () => {
    let etat = lignesBonReducer(ETAT_INITIAL_BON, { type: 'ajouter', produit: COMPRESSE })
    etat = lignesBonReducer(etat, { type: 'modifier', produitId: 1, champs: { mode: 'UNITE', quantite: 25 } })
    expect(etat.lignes[0]).toMatchObject({ mode: 'UNITE', quantite: 25 })
    etat = lignesBonReducer(etat, { type: 'retirer', produitId: 1 })
    expect(etat.lignes).toEqual([])
    expect(etat.active).toBeNull()
  })
})
